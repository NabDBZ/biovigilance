/**
 * EFVP et communications hors Québec (M7-24 ; REQ-M7-035, REQ-M7-036, REQ-M7-040, REQ-M7-041).
 *
 * - EFVP (art. 3.3, 17) : questionnaire (catégories, destinations, régime juridique) ; approbation
 *   signée (`approved`) par le responsable de la protection des renseignements personnels
 *   (`privacy_officer`, ou `qa` par délégation écrite : flag `m7.privacy_officer.fallback_qa`),
 *   qui vaut consultation du responsable ; conclusion adéquate exigée ; pour une communication
 *   hors Québec, l'évaluation du régime juridique est obligatoire. Revue `M7_EFVP_REVIEW`
 *   (24 mois) ; `privacy.efvp.approved`. `admin_system` (◐) ne gère que les EFVP de systèmes.
 * - Communication hors Québec (art. 17) : un flux n'est créé et actif qu'avec une EFVP approuvée
 *   **et** une entente écrite signée (`m7.errors.art17_efvp_required`).
 * - Barrière `M7_EFVP_BEFORE_GO_LIVE` : appliquée par `GET /releases/:id/gate` (M7-10).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  m7EfvpBodySchema,
  m7EsignBodySchema,
  m7TransferBodySchema,
  privacyEfvpApproved,
  type M7EfvpStatus,
} from '@biovigil/contracts/m7';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../../common/platform.js';
import {
  dateOrNull,
  hasRole,
  isoOrNull,
  meetRule,
  nextNumber,
  scheduleRule,
  signWith,
  torontoIsoDate,
} from '../../common/records.js';
import { addMonths } from '../../sops/sops.service.js';
import type { M7Store } from '../../store/store.js';

interface EfvpRow extends Record<string, unknown> {
  id: string;
  number: string;
  trigger: string;
  subjectRef: string;
  systemId: string | null;
  dataCategories: string[];
  destinations: string[];
  legalRegimeAssessment: string | null;
  risks: unknown;
  measures: unknown;
  responsableConsultedAt: Date | null;
  conclusion: string | null;
  documentVersionId: string | null;
  status: M7EfvpStatus;
  approvedAt: Date | null;
  approvedSignatureId: string | null;
  nextReviewAt: Date | null;
}

interface TransferRow extends Record<string, unknown> {
  id: string;
  supplierId: string | null;
  destination: string;
  purpose: string;
  efvpId: string;
  agreementDocVersionId: string;
  activeFrom: Date;
  activeTo: Date | null;
  status: string;
}

/** Déclencheurs d'EFVP « système » (◐ `admin_system`). */
const SYSTEM_TRIGGERS = new Set(['new_system', 'redesign']);

function view(r: EfvpRow) {
  return {
    id: r.id,
    number: r.number,
    trigger: r.trigger,
    subjectRef: r.subjectRef,
    dataCategories: [...r.dataCategories],
    destinations: [...r.destinations],
    legalRegimeAssessment: r.legalRegimeAssessment,
    responsableConsultedAt: isoOrNull(r.responsableConsultedAt),
    conclusion: r.conclusion,
    documentVersionId: r.documentVersionId,
    status: r.status,
    nextReviewAt: dateOrNull(r.nextReviewAt),
  };
}

function transferView(r: TransferRow) {
  return {
    id: r.id,
    supplierId: r.supplierId,
    destination: r.destination,
    purpose: r.purpose,
    efvpId: r.efvpId,
    agreementDocVersionId: r.agreementDocVersionId,
    activeFrom: dateOrNull(r.activeFrom) as string,
    activeTo: dateOrNull(r.activeTo),
  };
}

/** Service des EFVP et des communications hors Québec. */
export class EfvpService {
  /** Sous-service `/privacy/transfers`. */
  readonly transfers = {
    list: (ctx: RequestContext, q: Record<string, string | undefined> = {}) =>
      this.listTransfers(ctx, q),
    create: (ctx: RequestContext, raw: unknown) => this.createTransfer(ctx, raw),
    get: (ctx: RequestContext, id: string) => this.getTransfer(ctx, id),
    patch: (ctx: RequestContext, id: string, raw: unknown) => this.patchTransfer(ctx, id, raw),
  };

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private async require(id: string): Promise<EfvpRow> {
    const r = await this.store.get<EfvpRow>('m7PrivacyImpactAssessment', id);
    if (!r) m7Fail('not_found', { entity: 'efvp' });
    return r;
  }

  private assertScope(ctx: RequestContext, trigger: string): void {
    if (hasRole(ctx, 'privacy_officer', 'qa')) return;
    if (hasRole(ctx, 'admin_system') && SYSTEM_TRIGGERS.has(trigger)) return;
    m7Fail('forbidden', { trigger });
  }

  /** Le signataire est le responsable (ou l'AQ par délégation, flag prudent actif). */
  private async assertResponsable(ctx: RequestContext): Promise<void> {
    if (hasRole(ctx, 'privacy_officer')) return;
    if (hasRole(ctx, 'qa') && (await this.p.settings.flag('m7.privacy_officer.fallback_qa')))
      return;
    m7Fail('forbidden', { role: 'privacy_officer' });
  }

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.efvp.manage');
    const rows = await this.store.list<EfvpRow>('m7PrivacyImpactAssessment');
    return {
      items: rows
        .filter((r) => !q.status || r.status === q.status)
        .sort((a, b) => a.number.localeCompare(b.number))
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.efvp.manage');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7EfvpBodySchema, raw);
    this.assertScope(ctx, body.trigger);
    return write(this.p, ctx, 'm7.efvp.manage', async (tctx) => {
      const row = await this.store.insert<EfvpRow>(tctx, 'm7PrivacyImpactAssessment', {
        id: newId(this.p.clock),
        number: await nextNumber(
          this.store,
          'm7PrivacyImpactAssessment',
          'EFVP',
          this.p.clock.now(),
        ),
        trigger: body.trigger,
        subjectRef: body.subjectRef,
        systemId: null,
        dataCategories: body.dataCategories,
        destinations: body.destinations,
        legalRegimeAssessment: body.legalRegimeAssessment ?? null,
        risks: [],
        measures: [],
        responsableConsultedAt: null,
        conclusion: body.conclusion ?? null,
        documentVersionId: null,
        status: 'draft',
        approvedAt: null,
        approvedSignatureId: null,
        nextReviewAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('efvp', row.id),
        after: view(row),
      });
      return view(row);
    });
  }

  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7EfvpBodySchema).strict(), raw);
    const cur = await this.require(id);
    this.assertScope(ctx, body.trigger ?? cur.trigger);
    if (cur.status === 'approved' || cur.status === 'superseded') {
      m7Fail('invalid_transition', { from: cur.status, to: 'draft' });
    }
    return write(this.p, ctx, 'm7.efvp.manage', async (tctx) => {
      const next = await this.store.update<EfvpRow>(tctx, 'm7PrivacyImpactAssessment', id, {
        ...body,
        ...(body.legalRegimeAssessment !== undefined
          ? { legalRegimeAssessment: body.legalRegimeAssessment }
          : {}),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('efvp', id),
        before: view(cur),
        after: view(next),
        reason: 'rédaction de l’EFVP',
      });
      return view(next);
    });
  }

  /** `POST /privacy/efvp/:id/approve` : approbation signée par le responsable. */
  async approve(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7EsignBodySchema, raw);
    const cur = await this.require(id);
    await this.assertResponsable(ctx);
    if (cur.status === 'approved' || cur.status === 'superseded') {
      m7Fail('invalid_transition', { from: cur.status, to: 'approved' });
    }
    if (cur.conclusion !== 'adequate' && cur.conclusion !== 'adequate_with_measures') {
      m7Fail('efvp_not_approved', { conclusion: cur.conclusion });
    }
    if (cur.trigger === 'outside_quebec' && !cur.legalRegimeAssessment?.trim()) {
      m7Fail('invalid_input', { field: 'legalRegimeAssessment' });
    }
    return write(this.p, ctx, 'm7.efvp.manage', async (tctx) => {
      const sig = await signWith(this.p, tctx, body.esign, 'approved');
      const now = this.p.clock.now();
      const review = addMonths(torontoIsoDate(now), 24);
      // Une nouvelle approbation remplace l'EFVP précédente du même sujet.
      for (const old of await this.store.list<EfvpRow>('m7PrivacyImpactAssessment', {
        subjectRef: cur.subjectRef,
        status: 'approved',
      })) {
        await this.store.update(tctx, 'm7PrivacyImpactAssessment', old.id, {
          status: 'superseded',
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m7Ref('efvp', old.id),
          before: { status: 'approved' },
          after: { status: 'superseded' },
          reason: `remplacée par ${cur.number}`,
        });
      }
      const next = await this.store.update<EfvpRow>(tctx, 'm7PrivacyImpactAssessment', id, {
        status: 'approved',
        approvedAt: now,
        approvedSignatureId: sig.id,
        responsableConsultedAt: cur.responsableConsultedAt ?? now,
        nextReviewAt: new Date(`${review}T00:00:00Z`),
      });
      const ref = m7Ref('efvp', id);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: ref,
        before: { status: cur.status },
        after: { status: 'approved', signatureId: sig.id },
      });
      await meetRule(this.p, tctx, ref, 'M7_EFVP_REVIEW', { kind: 'document_signed', ref: sig.id });
      await scheduleRule(this.p, tctx, 'M7_EFVP_REVIEW', ref, now, {
        owner: { role: 'privacy_officer' },
      });
      await publish(this.p, tctx, privacyEfvpApproved, {
        efvpId: id as UUID,
        occurredAt: iso(now) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return view(next);
    });
  }

  async listTransfers(ctx: RequestContext, q: Record<string, string | undefined>) {
    await this.p.authz.assert(ctx, 'm7.efvp.manage');
    const rows = await this.store.list<TransferRow>('m7CrossBorderTransfer');
    return {
      items: rows.filter((r) => !q.supplierId || r.supplierId === q.supplierId).map(transferView),
    };
  }

  async getTransfer(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.efvp.manage');
    const r = await this.store.get<TransferRow>('m7CrossBorderTransfer', id);
    if (!r) m7Fail('not_found', { entity: 'transfer' });
    return transferView(r);
  }

  /** Art. 17 : EFVP approuvée et entente écrite signée, sinon `art17_efvp_required`. */
  private async assertArt17(ctx: RequestContext, efvpId: string, agreementVersionId: string) {
    const e = await this.store.get<EfvpRow>('m7PrivacyImpactAssessment', efvpId);
    if (!e || e.status !== 'approved') m7Fail('art17_efvp_required', { cause: 'efvp' });
    const v = await this.p.documents.getVersion(ctx, agreementVersionId as UUID);
    if (!v || (v.status !== 'signed' && v.status !== 'approved')) {
      m7Fail('art17_efvp_required', { cause: 'agreement' });
    }
  }

  /** Crée (et active) une communication hors Québec. */
  async createTransfer(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7TransferBodySchema, raw);
    await this.assertArt17(ctx, body.efvpId, body.agreementDocVersionId);
    return write(this.p, ctx, 'm7.efvp.manage', async (tctx) => {
      const today = torontoIsoDate(this.p.clock.now());
      const row = await this.store.insert<TransferRow>(tctx, 'm7CrossBorderTransfer', {
        id: newId(this.p.clock),
        supplierId: body.supplierId ?? null,
        destination: body.destination,
        purpose: body.purpose,
        efvpId: body.efvpId,
        agreementDocVersionId: body.agreementDocVersionId,
        activeFrom: new Date(`${body.activeFrom}T00:00:00Z`),
        activeTo: body.activeTo ? new Date(`${body.activeTo}T00:00:00Z`) : null,
        status: body.activeFrom <= today ? 'active' : 'draft',
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('cross_border_transfer', row.id),
        after: transferView(row),
      });
      return transferView(row);
    });
  }

  async patchTransfer(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7TransferBodySchema).strict(), raw);
    const cur = await this.store.get<TransferRow>('m7CrossBorderTransfer', id);
    if (!cur) m7Fail('not_found', { entity: 'transfer' });
    await this.assertArt17(
      ctx,
      body.efvpId ?? cur.efvpId,
      body.agreementDocVersionId ?? cur.agreementDocVersionId,
    );
    return write(this.p, ctx, 'm7.efvp.manage', async (tctx) => {
      const today = torontoIsoDate(this.p.clock.now());
      const activeTo = body.activeTo ?? dateOrNull(cur.activeTo);
      const next = await this.store.update<TransferRow>(tctx, 'm7CrossBorderTransfer', id, {
        ...(body.destination ? { destination: body.destination } : {}),
        ...(body.purpose ? { purpose: body.purpose } : {}),
        ...(body.efvpId ? { efvpId: body.efvpId } : {}),
        ...(body.agreementDocVersionId
          ? { agreementDocVersionId: body.agreementDocVersionId }
          : {}),
        ...(body.activeTo ? { activeTo: new Date(`${body.activeTo}T00:00:00Z`) } : {}),
        status: activeTo && activeTo < today ? 'ended' : 'active',
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('cross_border_transfer', id),
        before: transferView(cur),
        after: transferView(next),
        reason: 'mise à jour du flux hors Québec',
      });
      return transferView(next);
    });
  }
}
