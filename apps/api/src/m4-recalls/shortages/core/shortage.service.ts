/**
 * Pénuries, cessations, absence de vente et demandes des autorités (lot M4-13 ; M4 §3.1 D,
 * §3.2 « Pénurie », « Cessation » ; RAD C.01.014.7 à C.01.014.93, A-29.01 art. 60.0.6 ;
 * REQ-M4-020 à REQ-M4-035).
 *
 * - Jour 0 d'une pénurie prévue = date du **signal** (`m4.shortage.day0_from_signal`, QO-45),
 *   sinon prévision ou constat ; règle choisie par `selectShortageRule` (> 6 mois : au moins 6 mois
 *   avant ; ≤ 6 mois ou non prévue : 5 jours) ; jours civils (QO-45).
 * - Affichage HPS **manuel** avec preuve (n° HPS + capture) ; champs a) à l) FR et EN prêts à
 *   copier ; mises à jour et fin dans les 2 jours. La capture est téléversée (`POST /m0/files`) ;
 *   le service en crée la pièce jointe (`Attachment` de M0, auditée) rattachée à la pénurie, à la
 *   mise à jour ou à la cessation, et marque l'échéance `met` par l'état de l'entité (n° HPS et
 *   pièce jointe en preuve).
 * - Cessation : décision signée, règle de 12 mois ou de 5 jours (`selectDiscontinuationRule`), avis
 *   au ministre 30 jours après la date de cessation par M6 (adresse prudente QO-45).
 * - Absence de vente : alerte à dernière vente + 10 mois, échéance de 30 jours après 12 mois.
 * - Demandes : RAMQ 24 h (art. 60.0.6), ministre (C.01.014.93, échéance fixée).
 *
 * @packageDocumentation
 */
import {
  isBiovigilError,
  type AttachedFile,
  type DeadlineMetEvidence,
  type EntityRef,
  type JsonValue,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  m4AddMonths,
  m4AuthorityRequestCreateBodySchema,
  m4AuthorityResponseBodySchema,
  m4DiscontinuationCreateBodySchema,
  m4MinisterNoticeBodySchema,
  m4PostingBodySchema,
  m4ShortageCreateBodySchema,
  m4ShortageDismissBodySchema,
  m4ShortageUpdateCreateBodySchema,
  m4ShortageUpdatePostingBodySchema,
  selectDiscontinuationRule,
  selectShortageRule,
  supplyAuthorityRequestReceived,
  supplyDiscontinuationDecided,
  supplyDiscontinuationMinisterNotified,
  supplyDiscontinuationPosted,
  supplyShortageConfirmed,
  supplyShortageDismissed,
  supplyShortagePosted,
  supplyShortageResolved,
  supplyShortageUpdateRequired,
  supplyShortageUpdated,
} from '@biovigil/contracts/m4';
import { meetDeadlines, openDeadlines, scheduleDeadline } from '../../common/deadlines.js';
import type { M4NumberAllocator } from '../../common/numbering.js';
import {
  audit,
  consumeSignature,
  iso,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  signatureChallenge,
  torontoDate,
  torontoYear,
  write,
  type M4Platform,
} from '../../common/platform.js';
import { m4Destination } from '../../common/submissions.js';
import type {
  AuthorityRequestRow,
  DiscontinuationRow,
  NoSaleWatchRow,
  ShortageRow,
  ShortageUpdateRow,
} from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';

const sref = (id: UUID) => m4Ref('shortage', id);
const uref = (id: UUID) => m4Ref('shortage_update', id);
const dref = (id: UUID) => m4Ref('discontinuation', id);
const aref = (id: UUID) => m4Ref('authority_request', id);
const nref = (id: UUID) => m4Ref('no_sale_watch', id);

/**
 * Preuve de respect d'une échéance d'affichage HPS : état de l'entité (n° HPS consigné) et pièce
 * jointe de la capture. Pas `manual_with_document` : cette nature exige une signature `approved`
 * (M0), alors que l'affichage HPS est un acte manuel sans signature (M4 §3.2).
 */
function hpsEvidence(ref: string, evidence: AttachedFile, metAt: string): DeadlineMetEvidence {
  return { kind: 'entity_state', ref: `${ref};attachment:${evidence.attachmentId}`, metAt };
}

/** Métadonnées d'audit d'une preuve HPS (identifiants et empreinte seulement). */
function evidenceMetadata(evidence: AttachedFile): Record<string, JsonValue> {
  return {
    evidence: evidence.attachmentId,
    evidenceFileId: evidence.fileId,
    evidenceSha256: evidence.sha256,
  };
}

/** Fin de journée HE d'une date (jour 0 d'une règle en jours depuis une date). */
const dayAt = (day: string) => `${day}T12:00:00.000Z`;

/** Service des pénuries et cessations. */
export class ShortageService {
  /** Présentation → DIN et champs a) à l) (référentiel de M0, lu par son API ; injecté). */
  presentationInfo: (id: UUID) => Promise<Record<string, string>> = async () => ({});

  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
  ) {}

  /**
   * Pièce jointe de la preuve d'affichage HPS (capture) à partir du fichier téléversé
   * (`POST /m0/files`) : créée par le stockage de M0 dans la transaction, avec audit
   * (`m0/attachment`). Fichier inconnu ou stockage absent : `M4_EVIDENCE_FILE_NOT_FOUND`.
   */
  private async attachEvidence(
    tctx: TxRequestContext,
    owner: EntityRef,
    fileId: string,
  ): Promise<AttachedFile> {
    const attach = this.p.storage?.attach?.bind(this.p.storage);
    if (!attach) m4Fail('M4_EVIDENCE_FILE_NOT_FOUND', { postingEvidenceId: fileId });
    try {
      return await attach(tctx, { owner, fileId: fileId as UUID });
    } catch (e) {
      if (isBiovigilError(e) && e.code === 'NOT_FOUND') {
        m4Fail('M4_EVIDENCE_FILE_NOT_FOUND', { postingEvidenceId: fileId });
      }
      throw e;
    }
  }

  private payload(s: ShortageRow) {
    return {
      shortageId: s.id,
      productPresentationId: s.productPresentationId,
      rule: (s.rule as 'unanticipated' | null) ?? null,
      status: s.status as 'confirmed',
      at: nowIso(this.p.clock),
    };
  }

  async view(s: ShortageRow) {
    const updates = await this.store.find('m4ShortageUpdate', { shortageId: s.id });
    const { day0At: _d, dismissSignatureId: _s, createdAt: _c, ...rest } = s;
    return {
      ...rest,
      rule: s.rule as 'unanticipated' | null,
      status: s.status as 'confirmed',
      updates: updates.map((u) => ({
        id: u.id,
        shortageId: u.shortageId,
        changeType: u.changeType as 'other',
        changeIdentifiedAt: u.changeIdentifiedAt,
        postedAt: u.postedAt,
        postingEvidenceId: u.postingEvidenceId,
      })),
      deadlines: [
        ...(await this.p.deadlines.listForEntity(sref(s.id))),
        ...(
          await Promise.all(updates.map((u) => this.p.deadlines.listForEntity(uref(u.id))))
        ).flat(),
      ],
    };
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.shortage.read');
    return this.view(await mustGet(this.store, 'm4Shortage', id));
  }

  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm4.shortage.read');
    return Promise.all((await this.store.find('m4Shortage')).map((s) => this.view(s)));
  }

  /** Programme l'échéance d'affichage selon la règle (jour 0 conservé). */
  private async scheduleRule(tctx: TxRequestContext, s: ShortageRow) {
    const day0 = torontoDate(s.day0At);
    const sel = selectShortageRule(day0, s.anticipatedStartDate, torontoDate(this.p.clock.now()));
    s.rule = sel.rule;
    if (sel.code === 'M4_SHORTAGE_ANTICIPATED_GT6M' && s.anticipatedStartDate) {
      // « Au moins 6 mois avant » : le jour 0 du moteur est la date cible (offset_before).
      await scheduleDeadline(this.p, tctx, sel.code, sref(s.id), dayAt(s.anticipatedStartDate), {
        note: `jour 0 de la prévision : ${day0}`,
      });
    } else {
      await scheduleDeadline(this.p, tctx, sel.code, sref(s.id), s.day0At);
    }
  }

  /** `POST /shortages` : confirmation d'un signal ou pénurie saisie. */
  async confirm(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4ShortageCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.shortage.manage', undefined, async (tctx) => {
      // REQ-M4-026 (C.01.014.9(5)) : une pénurie qui résulte d'une décision de cesser la vente
      // suit le régime de la cessation (C.01.014.91), jamais celui de C.01.014.9.
      const [disc] = (
        await this.store.find(
          'm4Discontinuation',
          { productPresentationId: b.productPresentationId as UUID },
          tctx,
        )
      ).filter((d) => d.status !== 'withdrawn');
      if (disc || b.reasonCode === 'discontinuation') {
        m4Fail('M4_SHORTAGE_IS_DISCONTINUATION', {
          productPresentationId: b.productPresentationId,
          ...(disc ? { discontinuationId: disc.id } : {}),
        });
      }
      const fromSignal = await this.p.flags.bool('SHORTAGE_DAY0_FROM_SIGNAL');
      const candidates = (
        fromSignal
          ? [b.signalAt, b.determinedAt, b.identifiedAt]
          : [b.determinedAt, b.identifiedAt, b.signalAt]
      ).filter(Boolean) as string[];
      const day0At = iso(candidates[0] as string);
      const s: ShortageRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'PEN', torontoYear(day0At)),
        productPresentationId: b.productPresentationId as UUID,
        signalId: (b.signalId as UUID | undefined) ?? null,
        signalAt: b.signalAt ? iso(b.signalAt) : null,
        determinedAt: b.determinedAt ? iso(b.determinedAt) : null,
        identifiedAt: b.identifiedAt ? iso(b.identifiedAt) : null,
        day0At,
        rule: null,
        anticipatedStartDate: b.anticipatedStartDate ?? null,
        actualStartDate: b.actualStartDate ?? null,
        estimatedEndDate: b.estimatedEndDate ?? null,
        actualEndDate: null,
        reasonCode: b.reasonCode ?? null,
        reasonFr: b.reasonFr ?? null,
        reasonEn: b.reasonEn ?? null,
        tier3: b.tier3 ?? false,
        hpsReportId: null,
        postedAt: null,
        postingEvidenceId: null,
        recallId: (b.recallId as UUID | undefined) ?? null,
        dismissJustification: null,
        dismissSignatureId: null,
        status: 'confirmed',
        createdAt: nowIso(this.p.clock),
      };
      await this.store.insert(tctx, 'm4Shortage', s);
      await this.scheduleRule(tctx, s);
      await this.store.update(tctx, 'm4Shortage', s);
      await audit(this.p, tctx, {
        action: 'create',
        entity: sref(s.id),
        after: {
          number: s.number,
          rule: s.rule,
          day0At,
          anticipatedStartDate: s.anticipatedStartDate,
        },
        metadata: { day0FromSignal: fromSignal },
      });
      await publish(this.p, tctx, supplyShortageConfirmed, this.payload(s));
      return s;
    });
    return this.view(row);
  }

  async dismissChallenge(ctx: RequestContext, id: UUID, justification: string) {
    await this.p.authz.assert(ctx, 'm4.shortage.dismiss', { entity: sref(id) });
    return signatureChallenge(this.p, ctx, sref(id), { id, justification }, 'reviewed');
  }

  /** `POST /shortages/{id}/dismiss` : rejet justifié et signé (`reviewed`). */
  async dismiss(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4ShortageDismissBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.shortage.dismiss',
      { entity: sref(id) },
      async (tctx) => {
        const s = await mustGet(this.store, 'm4Shortage', id, tctx);
        if (!['signal', 'confirmed'].includes(s.status) || s.postedAt) {
          m4Fail('M4_INVALID_TRANSITION', { from: s.status, action: 'dismiss' });
        }
        const sig = await consumeSignature(this.p, tctx, b.esign, 'reviewed', {
          entity: sref(id),
          snapshot: { id, justification: b.justification },
        });
        Object.assign(s, {
          status: 'dismissed',
          dismissJustification: b.justification,
          dismissSignatureId: sig.id,
        });
        await this.store.update(tctx, 'm4Shortage', s);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: sref(id),
          after: { status: 'dismissed' },
          reason: b.justification,
        });
        await publish(this.p, tctx, supplyShortageDismissed, this.payload(s));
        return s;
      },
    );
    return this.view(row);
  }

  /** `POST /shortages/{id}/posting` : preuve d'affichage HPS (n° + capture). */
  async posting(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4PostingBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.shortage.post', { entity: sref(id) }, async (tctx) => {
      const s = await mustGet(this.store, 'm4Shortage', id, tctx);
      if (s.status !== 'confirmed')
        m4Fail('M4_INVALID_TRANSITION', { from: s.status, action: 'post' });
      for (const f of ['reasonFr', 'reasonEn'] as const) {
        if (!s[f]) m4Fail('M4_MISSING_FIELD', { field: f });
      }
      const evidence = await this.attachEvidence(tctx, sref(id), b.postingEvidenceId);
      Object.assign(s, {
        hpsReportId: b.hpsReportId,
        postedAt: iso(b.postedAt),
        postingEvidenceId: evidence.attachmentId,
        status: s.actualStartDate ? 'posted_actual' : 'posted_anticipated',
      });
      await this.store.update(tctx, 'm4Shortage', s);
      for (const d of await openDeadlines(this.p, sref(id))) {
        await this.p.deadlines.markMet(
          tctx,
          d.id,
          hpsEvidence(`hps:${b.hpsReportId}`, evidence, iso(b.postedAt)),
        );
      }
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: sref(id),
        after: { status: s.status, hpsReportId: b.hpsReportId },
        metadata: evidenceMetadata(evidence),
      });
      await publish(this.p, tctx, supplyShortagePosted, this.payload(s));
      return s;
    });
    return this.view(row);
  }

  /** `POST /shortages/{id}/updates` : changement constaté → échéance de 2 jours. */
  async addUpdate(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4ShortageUpdateCreateBodySchema, raw);
    return write(this.p, ctx, 'm4.shortage.manage', { entity: sref(id) }, async (tctx) => {
      const s = await mustGet(this.store, 'm4Shortage', id, tctx);
      if (!s.status.startsWith('posted_')) {
        m4Fail('M4_INVALID_TRANSITION', { from: s.status, action: 'update' });
      }
      const { changeType, changeIdentifiedAt, ...payload } = b;
      const u: ShortageUpdateRow = {
        id: newId(this.p.clock),
        shortageId: id,
        changeType,
        changeIdentifiedAt: iso(changeIdentifiedAt),
        postedAt: null,
        payload: payload as JsonValue,
        postingEvidenceId: null,
      };
      await this.store.insert(tctx, 'm4ShortageUpdate', u);
      // Fin (capacité de répondre) : jour 0 = date de fin réelle (REQ-M4-025).
      if (changeType === 'resolved') {
        const end = b.actualEndDate ?? torontoDate(u.changeIdentifiedAt);
        await scheduleDeadline(this.p, tctx, 'M4_SHORTAGE_END_2D', uref(u.id), dayAt(end));
      } else {
        await scheduleDeadline(
          this.p,
          tctx,
          'M4_SHORTAGE_UPDATE_2D',
          uref(u.id),
          u.changeIdentifiedAt,
        );
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: uref(u.id),
        after: { shortageId: id, changeType, changeIdentifiedAt: u.changeIdentifiedAt },
      });
      await publish(this.p, tctx, supplyShortageUpdateRequired, {
        shortageId: id,
        updateId: u.id,
        occurredAt: nowIso(this.p.clock),
      });
      return u;
    });
  }

  /** `POST /shortages/{id}/updates/{uid}/posting` : mise à jour affichée (preuve). */
  async postUpdate(ctx: RequestContext, id: UUID, uid: UUID, raw: unknown) {
    const b = parseM4Input(m4ShortageUpdatePostingBodySchema, raw);
    return write(this.p, ctx, 'm4.shortage.post', { entity: sref(id) }, async (tctx) => {
      const s = await mustGet(this.store, 'm4Shortage', id, tctx);
      const u = await mustGet(this.store, 'm4ShortageUpdate', uid, tctx);
      if (u.shortageId !== id) m4Fail('M4_NOT_FOUND', { updateId: uid });
      if (u.postedAt) m4Fail('M4_INVALID_TRANSITION', { from: 'posted', action: 'post' });
      const evidence = await this.attachEvidence(tctx, uref(uid), b.postingEvidenceId);
      Object.assign(u, { postedAt: iso(b.postedAt), postingEvidenceId: evidence.attachmentId });
      await this.store.update(tctx, 'm4ShortageUpdate', u);
      for (const d of await openDeadlines(this.p, uref(uid))) {
        await this.p.deadlines.markMet(
          tctx,
          d.id,
          hpsEvidence(`hps-update:${uid}`, evidence, u.postedAt as string),
        );
      }
      const p = u.payload as Record<string, string | undefined>;
      if (u.changeType === 'start_actual') {
        s.status = 'posted_actual';
        s.actualStartDate = p.actualStartDate ?? torontoDate(u.changeIdentifiedAt);
      }
      if (u.changeType === 'end_date_changed' && p.estimatedEndDate)
        s.estimatedEndDate = p.estimatedEndDate;
      if (u.changeType === 'avoided') s.status = 'avoided';
      if (u.changeType === 'resolved') {
        s.status = 'resolved';
        s.actualEndDate = p.actualEndDate ?? torontoDate(u.changeIdentifiedAt);
      }
      await this.store.update(tctx, 'm4Shortage', s);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: sref(id),
        after: { status: s.status, update: uid },
        metadata: evidenceMetadata(evidence),
      });
      await publish(
        this.p,
        tctx,
        s.status === 'resolved' ? supplyShortageResolved : supplyShortageUpdated,
        this.payload(s),
      );
      return u;
    });
  }

  /** `GET /shortages/{id}/hps-payload` : champs a) à l) (C.01.014.9(1)). */
  async hpsPayload(ctx: RequestContext, id: UUID, lang: 'fr' | 'en') {
    await this.p.authz.assert(ctx, 'm4.shortage.read');
    const s = await mustGet(this.store, 'm4Shortage', id);
    const info = await this.presentationInfo(s.productPresentationId);
    const v = (k: string) => info[k] ?? '';
    const values: Record<string, string> = {
      a: 'Biomed',
      b: v('din'),
      c: v(`brand_${lang}`),
      d: v(`ingredients_${lang}`),
      e: v('atc'),
      f: v('strength'),
      g: v(`dosage_form_${lang}`),
      h: v('pack'),
      i: v(`route_${lang}`),
      j: s.actualStartDate ?? s.anticipatedStartDate ?? '',
      k: s.estimatedEndDate ?? '',
      l: (lang === 'fr' ? s.reasonFr : s.reasonEn) ?? '',
    };
    return {
      lang,
      fields: Object.entries(values).map(([code, value]) => ({
        code: code as 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l',
        labelKey: `m4.hps.fields.${code}`,
        value,
      })),
    };
  }

  // ───────────────────────────── Cessations ─────────────────────────────

  async discontinuationChallenge(ctx: RequestContext, raw: Record<string, unknown>) {
    await this.p.authz.assert(ctx, 'm4.discontinuation.manage');
    const { esign: _e, ...data } = raw;
    return signatureChallenge(
      this.p,
      ctx,
      m4Ref('discontinuation', data.productPresentationId as UUID),
      data as JsonValue,
      'authored',
    );
  }

  /** `POST /discontinuations` : décision signée (`authored`), règle 12 mois ou 5 jours, avis 30 j. */
  async decideDiscontinuation(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4DiscontinuationCreateBodySchema, raw);
    return write(this.p, ctx, 'm4.discontinuation.manage', undefined, async (tctx) => {
      const { esign, ...data } = b;
      const sig = await consumeSignature(this.p, tctx, esign, 'authored', {
        entity: m4Ref('discontinuation', b.productPresentationId as UUID),
        snapshot: data as JsonValue,
      });
      const decisionAt = iso(b.decisionAt);
      const d: DiscontinuationRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'CES', torontoYear(decisionAt)),
        productPresentationId: b.productPresentationId as UUID,
        decisionAt,
        decisionSignatureId: sig.id,
        discontinuationDate: b.discontinuationDate,
        reasonFr: b.reasonFr,
        reasonEn: b.reasonEn,
        hpsReportId: null,
        postedAt: null,
        latestExpiryDate: null,
        latestExpiryLot: null,
        ministerNoticeSubmissionId: null,
        status: 'decided',
      };
      await this.store.insert(tctx, 'm4Discontinuation', d);
      const rule = selectDiscontinuationRule(
        torontoDate(decisionAt),
        b.discontinuationDate,
        torontoDate(this.p.clock.now()),
      );
      if (rule.code === 'M4_DISCONTINUATION_GT12M') {
        await scheduleDeadline(this.p, tctx, rule.code, dref(d.id), dayAt(b.discontinuationDate));
      } else {
        await scheduleDeadline(this.p, tctx, rule.code, dref(d.id), decisionAt);
      }
      await scheduleDeadline(
        this.p,
        tctx,
        'M4_DISCONTINUATION_MINISTER_30D',
        dref(d.id),
        dayAt(b.discontinuationDate),
      );
      await audit(this.p, tctx, {
        action: 'sign',
        entity: dref(d.id),
        after: { number: d.number, discontinuationDate: d.discontinuationDate, rule: rule.code },
      });
      await publish(this.p, tctx, supplyDiscontinuationDecided, {
        discontinuationId: d.id,
        productPresentationId: d.productPresentationId,
        discontinuationDate: d.discontinuationDate,
      });
      return d;
    });
  }

  /** Affichage HPS de la cessation (preuve). */
  async postDiscontinuation(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4PostingBodySchema, raw);
    return write(this.p, ctx, 'm4.discontinuation.manage', { entity: dref(id) }, async (tctx) => {
      const d = await mustGet(this.store, 'm4Discontinuation', id, tctx);
      if (d.status !== 'decided')
        m4Fail('M4_INVALID_TRANSITION', { from: d.status, action: 'post' });
      const evidence = await this.attachEvidence(tctx, dref(id), b.postingEvidenceId);
      Object.assign(d, { hpsReportId: b.hpsReportId, postedAt: iso(b.postedAt), status: 'posted' });
      await this.store.update(tctx, 'm4Discontinuation', d);
      for (const code of ['M4_DISCONTINUATION_GT12M', 'M4_DISCONTINUATION_LE12M_5D']) {
        await meetDeadlines(
          this.p,
          tctx,
          dref(id),
          code,
          hpsEvidence(`hps:${b.hpsReportId}`, evidence, d.postedAt as string),
        );
      }
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: dref(id),
        after: { status: 'posted', hpsReportId: b.hpsReportId },
        metadata: evidenceMetadata(evidence),
      });
      await publish(this.p, tctx, supplyDiscontinuationPosted, {
        discontinuationId: id,
        productPresentationId: d.productPresentationId,
        discontinuationDate: d.discontinuationDate,
      });
      return d;
    });
  }

  /** `POST /discontinuations/{id}/minister-notice` : avis C.01.014.7 transmis par M6. */
  async ministerNotice(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4MinisterNoticeBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.discontinuation.manage', { entity: dref(id) });
    const d0 = await mustGet(this.store, 'm4Discontinuation', id);
    const [deadline] = await openDeadlines(this.p, dref(id), 'M4_DISCONTINUATION_MINISTER_30D');
    const dest = m4Destination('shortage_minister');
    const sub = await this.p.submissions.request({
      sourceModule: 'm4',
      sourceRef: `m4:discontinuation:${id}:minister_notice`,
      sourceEntity: dref(id),
      authority: dest.authority,
      ...(dest.channel ? { channelHint: dest.channel } : {}),
      documentVersionIds: [b.documentVersionId as UUID],
      ...(deadline ? { deadlineId: deadline.id } : {}),
    });
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const d = await mustGet(this.store, 'm4Discontinuation', d0.id, tctx);
      Object.assign(d, {
        latestExpiryDate: b.latestExpiryDate,
        latestExpiryLot: b.latestExpiryLot,
        ministerNoticeSubmissionId: sub.submissionId,
      });
      await this.store.update(tctx, 'm4Discontinuation', d);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: dref(id),
        after: { submissionId: sub.submissionId, addresses: dest.addresses },
      });
      return d;
    });
  }

  // ───────────────────────────── Absence de vente ─────────────────────────────

  /** Met à jour la surveillance d'un DIN depuis sa dernière vente importée (C.01.014.71). */
  async watchNoSale(tctx: TxRequestContext, productPresentationId: UUID, lastSale: string) {
    const [existing] = await this.store.find('m4NoSaleWatch', { productPresentationId }, tctx);
    const periodEnd = m4AddMonths(lastSale, 12);
    const row: NoSaleWatchRow = {
      id: existing?.id ?? newId(this.p.clock),
      productPresentationId,
      lastSaleAt: lastSale,
      periodEndAt: periodEnd,
      alertAt: m4AddMonths(lastSale, 10),
      noticeSubmissionId: existing?.noticeSubmissionId ?? null,
      resumedSaleAt: null,
    };
    if (existing) await this.store.update(tctx, 'm4NoSaleWatch', row);
    else await this.store.insert(tctx, 'm4NoSaleWatch', row);
    await scheduleDeadline(
      this.p,
      tctx,
      'M4_NO_SALE_12M_MINISTER_30D',
      nref(row.id),
      dayAt(periodEnd),
    );
    return row;
  }

  async noSaleWatch(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm4.shortage.read');
    const rows = await this.store.find('m4NoSaleWatch');
    return Promise.all(
      rows.map(async (w) => ({
        ...w,
        deadline: (await this.p.deadlines.listForEntity(nref(w.id)))[0] ?? null,
      })),
    );
  }

  // ───────────────────────────── Demandes des autorités ─────────────────────────────

  /** `POST /authority-requests` : RAMQ 24 h (art. 60.0.6) ou échéance fixée par le ministre. */
  async authorityRequest(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4AuthorityRequestCreateBodySchema, raw);
    return write(this.p, ctx, 'm4.authority_request.respond', undefined, async (tctx) => {
      const receivedAt = iso(b.receivedAt);
      const ramq = b.basis === 'A-29.01_60.0.6';
      // REQ-M4-034 : avis du ministre (art. 60.0.5, 60.1) consignés avec leurs effets, pendant
      // l'avis ; aucune règle d'échéance au registre (aucune échéance programmée).
      const notice = b.basis === 'A-29.01_60.0.5' || b.basis === 'A-29.01_60.1';
      if (!ramq && !b.dueAt) m4Fail('M4_MISSING_FIELD', { field: 'dueAt' });
      if (notice && !b.effects) m4Fail('M4_MISSING_FIELD', { field: 'effects' });
      const r: AuthorityRequestRow = {
        id: newId(this.p.clock),
        authority: b.authority,
        basis: b.basis,
        receivedAt,
        dueAt: ramq
          ? new Date(Date.parse(receivedAt) + 24 * 3600_000).toISOString()
          : iso(b.dueAt as string),
        entityRef: b.entityRef ?? null,
        responseDocVersionId: null,
        submissionId: null,
      };
      await this.store.insert(tctx, 'm4AuthorityRequest', r);
      const rule = ramq
        ? 'M4_RAMQ_STOCK_INFO_24H'
        : b.basis === 'C.01.051(2)'
          ? 'M4_RECALL_HC_ADDITIONAL_COMMS'
          : 'M4_SHORTAGE_HC_INFO_REQUEST';
      if (!notice) {
        await scheduleDeadline(
          this.p,
          tctx,
          rule,
          aref(r.id),
          receivedAt,
          ramq ? {} : { dueAt: r.dueAt },
        );
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: aref(r.id),
        after: {
          authority: r.authority,
          basis: r.basis,
          dueAt: r.dueAt,
          ...(notice ? { noticeEndsAt: r.dueAt, effects: b.effects ?? null } : {}),
        },
      });
      await publish(this.p, tctx, supplyAuthorityRequestReceived, {
        authorityRequestId: r.id,
        authority: r.authority as 'MSSS_RAMQ',
        occurredAt: nowIso(this.p.clock),
        actorId: tctx.actor.id,
      });
      return { ...r, deadlines: await this.p.deadlines.listForEntity(aref(r.id)) };
    });
  }

  /**
   * `POST /authority-requests/{id}/respond` : réponse transmise par M6 (mode paquet) ; l'échéance
   * est marquée `met` à l'envoi consigné (INT-03). La génération automatique depuis les stocks
   * n'est pas livrée : la version de document de la réponse est exigée.
   */
  async respondToAuthority(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4AuthorityResponseBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.authority_request.respond', { entity: aref(id) });
    const a0 = await mustGet(this.store, 'm4AuthorityRequest', id);
    if (a0.basis === 'A-29.01_60.0.5' || a0.basis === 'A-29.01_60.1') {
      m4Fail('M4_INVALID_TRANSITION', { action: 'respond', basis: a0.basis });
    }
    if (!b.documentVersionId) m4Fail('M4_MISSING_FIELD', { field: 'documentVersionId' });
    const dest = m4Destination(
      a0.authority === 'MSSS_RAMQ'
        ? 'ramq_stock_info'
        : a0.authority === 'HC_ROEB'
          ? 'recall_hc_roeb'
          : 'shortage_minister',
    );
    const [deadline] = await openDeadlines(this.p, aref(id));
    const sub = await this.p.submissions.request({
      sourceModule: 'm4',
      sourceRef: `m4:authority_request:${id}:response`,
      sourceEntity: aref(id),
      authority: dest.authority,
      ...(dest.channel ? { channelHint: dest.channel } : {}),
      documentVersionIds: [b.documentVersionId as UUID],
      ...(deadline ? { deadlineId: deadline.id } : {}),
    });
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const a = await mustGet(this.store, 'm4AuthorityRequest', id, tctx);
      Object.assign(a, {
        responseDocVersionId: b.documentVersionId,
        submissionId: sub.submissionId,
      });
      await this.store.update(tctx, 'm4AuthorityRequest', a);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: aref(id),
        after: { submissionId: sub.submissionId, addresses: dest.addresses },
      });
      return { ...a, deadlines: await this.p.deadlines.listForEntity(aref(id)) };
    });
  }

  /** Envoi consigné par M6 d'un avis ou d'une réponse. */
  async onSubmissionSent(tctx: TxRequestContext, submissionId: UUID, sentAt: string) {
    const [d] = await this.store.find(
      'm4Discontinuation',
      { ministerNoticeSubmissionId: submissionId },
      tctx,
    );
    if (d) {
      d.status = 'minister_notified';
      await this.store.update(tctx, 'm4Discontinuation', d);
      await meetDeadlines(this.p, tctx, dref(d.id), 'M4_DISCONTINUATION_MINISTER_30D', {
        kind: 'submission_ack',
        ref: `submission:${submissionId}`,
        metAt: sentAt,
      });
      await publish(this.p, tctx, supplyDiscontinuationMinisterNotified, {
        discontinuationId: d.id,
        productPresentationId: d.productPresentationId,
        discontinuationDate: d.discontinuationDate,
      });
      return true;
    }
    const [a] = await this.store.find('m4AuthorityRequest', { submissionId }, tctx);
    if (a) {
      for (const dl of await openDeadlines(this.p, aref(a.id))) {
        await this.p.deadlines.markMet(tctx, dl.id, {
          kind: 'submission_ack',
          ref: `submission:${submissionId}`,
          metAt: iso(sentAt),
        });
      }
      return true;
    }
    return false;
  }
}
