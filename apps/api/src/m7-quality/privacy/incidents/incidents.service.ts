/**
 * Incidents de confidentialité et registre (M7-25, spec §3.4 ; REQ-M7-034, REQ-M7-037,
 * REQ-M7-038, REQ-M7-039).
 *
 * `reported` → `contained` (mesures) → `assessed_low` | `assessed_serious` (grille art. 3.7 :
 * sensibilité, conséquences, probabilité ; signée par le responsable, ce qui vaut avis du
 * responsable) → `notified` (avis à la CAI et aux personnes, ou motif de report) → `closed`
 * (registre complet). Échéances internes prudentes : `M7_PRIVACY_INCIDENT_ASSESS` (72 h depuis
 * `awareAt`) et `M7_PRIVACY_NOTICE` (72 h depuis la conclusion « préjudice sérieux »).
 * Les textes (description, circonstances, évaluation, mesures) sont chiffrés (`PiiCrypto`),
 * masqués dans les vues et ne sortent en clair que dans l'export du registre (audité).
 * Conservation : `retentionUntil` = date de prise de connaissance + 5 ans (classe
 * `M7_INCIDENT_REGISTER_RETENTION`).
 *
 * @packageDocumentation
 */
import type { EntityRef, IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  m7IncidentActionBodySchema,
  m7IncidentReportBodySchema,
  privacyIncidentReported,
  privacyIncidentSeriousHarmAssessed,
  type M7PrivacyIncidentStatus,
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
  hasRole,
  isoOrNull,
  meetRule,
  nextNumber,
  scheduleRule,
  signWith,
  torontoIsoDate,
} from '../../common/records.js';
import type { M7Store } from '../../store/store.js';
import {
  caiNoticeDraft,
  personsNoticeDraft,
  type NoticeDraft,
} from '../../templates/privacy-notices.js';

/** Entité de l'incident (type déclaré par les contrats, classe 5 ans). */
const ENTITY = 'm7_privacy_incident';
const MASKED = { masked: true as const };

interface IncidentRow extends Record<string, unknown> {
  id: string;
  number: string;
  infoDescription: Uint8Array;
  circumstances: Uint8Array;
  occurredFrom: Date | null;
  occurredTo: Date | null;
  awareAt: Date;
  affectedCount: number | null;
  affectedCountApprox: boolean;
  riskAssessment: Uint8Array | null;
  seriousHarmRisk: boolean | null;
  caiNoticeAt: Date | null;
  personsNoticeAt: Date | null;
  publicNotice: boolean;
  publicNoticeReason: string | null;
  measures: Uint8Array | null;
  responsableConsultedAt: Date | null;
  status: M7PrivacyIncidentStatus;
  retentionUntil: Date;
  linkedPvCaseRef: string | null;
  reportedById: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Les 8 éléments du registre (Règlement A-2.1, r. 3.1, art. 7). */
export const M7_REGISTER_ELEMENTS = [
  'infoDescription',
  'circumstances',
  'occurredPeriod',
  'awareAt',
  'affectedCount',
  'riskAssessment',
  'notices',
  'measures',
] as const;

function view(r: IncidentRow) {
  return {
    id: r.id,
    number: r.number,
    infoDescription: MASKED,
    circumstances: MASKED,
    occurredFrom: isoOrNull(r.occurredFrom),
    occurredTo: isoOrNull(r.occurredTo),
    awareAt: isoOrNull(r.awareAt) as string,
    affectedCount: r.affectedCount,
    affectedCountApprox: r.affectedCountApprox,
    riskAssessment: r.riskAssessment ? MASKED : null,
    seriousHarmRisk: r.seriousHarmRisk,
    caiNoticeAt: isoOrNull(r.caiNoticeAt),
    personsNoticeAt: isoOrNull(r.personsNoticeAt),
    publicNotice: r.publicNotice,
    measures: r.measures ? MASKED : null,
    responsableConsultedAt: isoOrNull(r.responsableConsultedAt),
    status: r.status,
    retentionUntil: (isoOrNull(r.retentionUntil) as string).slice(0, 10),
    linkedPvCaseRef: r.linkedPvCaseRef,
    createdAt: isoOrNull(r.createdAt),
    updatedAt: isoOrNull(r.updatedAt),
  };
}

/** Échappe une cellule CSV. */
const csv = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Service des incidents de confidentialité. */
export class IncidentsService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private ref(id: string): EntityRef {
    return m7Ref(ENTITY, id);
  }

  private async require(id: string): Promise<IncidentRow> {
    const r = await this.store.get<IncidentRow>('m7PrivacyIncident', id);
    if (!r) m7Fail('not_found', { entity: 'privacy_incident' });
    return r;
  }

  /** Responsable (`privacy_officer`) ou l'AQ par délégation écrite (flag prudent actif). */
  private async assertResponsable(ctx: RequestContext): Promise<void> {
    if (hasRole(ctx, 'privacy_officer')) return;
    if (hasRole(ctx, 'qa') && (await this.p.settings.flag('m7.privacy_officer.fallback_qa')))
      return;
    m7Fail('forbidden', { role: 'privacy_officer' });
  }

  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.privacy_incident.read');
    const rows = await this.store.list<IncidentRow>('m7PrivacyIncident');
    return {
      items: rows.sort((a, b) => a.number.localeCompare(b.number)).map(view),
      nextCursor: null,
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.privacy_incident.read');
    return view(await this.require(id));
  }

  /** `POST /privacy/incidents` : signalement par tout employé (textes chiffrés). */
  async report(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7IncidentReportBodySchema, raw);
    const awareAt = new Date(body.awareAt);
    if (awareAt.getTime() > this.p.clock.now().getTime())
      m7Fail('invalid_input', { field: 'awareAt' });
    const id = newId(this.p.clock);
    const ref = this.ref(id);
    const infoDescription = await this.p.pii.encrypt(ref, body.infoDescription);
    const circumstances = await this.p.pii.encrypt(ref, body.circumstances);
    const [y, m, d] = torontoIsoDate(awareAt).split('-');
    const retention = new Date(`${Number(y) + 5}-${m}-${d}T00:00:00Z`);
    return write(this.p, ctx, 'm7.privacy_incident.report', async (tctx) => {
      const row = await this.store.insert<IncidentRow>(tctx, 'm7PrivacyIncident', {
        id,
        number: await nextNumber(this.store, 'm7PrivacyIncident', 'INC-RP', this.p.clock.now()),
        infoDescription,
        circumstances,
        occurredFrom: body.occurredFrom ? new Date(body.occurredFrom) : null,
        occurredTo: body.occurredTo ? new Date(body.occurredTo) : null,
        awareAt,
        affectedCount: body.affectedCount ?? null,
        affectedCountApprox: body.affectedCountApprox,
        riskAssessment: null,
        seriousHarmRisk: null,
        caiNoticeAt: null,
        personsNoticeAt: null,
        publicNotice: false,
        publicNoticeReason: null,
        measures: null,
        responsableConsultedAt: null,
        status: 'reported',
        retentionUntil: retention,
        linkedPvCaseRef: body.linkedPvCaseRef ?? null,
        reportedById: ctx.actor.id,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref,
        after: {
          number: row.number,
          status: 'reported',
          awareAt: iso(awareAt),
          affectedCount: row.affectedCount,
        },
      });
      await scheduleRule(this.p, tctx, 'M7_PRIVACY_INCIDENT_ASSESS', ref, awareAt, {
        owner: { role: 'privacy_officer' },
      });
      await publish(this.p, tctx, privacyIncidentReported, { incidentId: id });
      return { incidentId: id };
    });
  }

  /** `POST /privacy/incidents/:id/(assess|notify|close)` (§3.4). */
  async act(ctx: RequestContext, id: string, action: 'assess' | 'notify' | 'close', raw: unknown) {
    const body = parseM7Input(m7IncidentActionBodySchema, raw ?? {});
    const cur = await this.require(id);
    const ref = this.ref(id);
    if (action === 'assess') {
      if (cur.status === 'reported') {
        if (!body.measures) m7Fail('invalid_input', { field: 'measures' });
        const measures = await this.p.pii.encrypt(ref, body.measures);
        return this.update(
          ctx,
          cur,
          'contained',
          { measures },
          'confinement et mesures immédiates (art. 3.5)',
        );
      }
      if (cur.status !== 'contained')
        m7Fail('invalid_transition', { from: cur.status, to: 'assessed' });
      if (!body.riskAssessment || body.seriousHarmRisk === undefined) {
        m7Fail('invalid_input', { field: 'riskAssessment' });
      }
      await this.assertResponsable(ctx);
      const riskAssessment = await this.p.pii.encrypt(ref, body.riskAssessment);
      const extraMeasures = body.measures
        ? { measures: await this.p.pii.encrypt(ref, body.measures) }
        : {};
      const to: M7PrivacyIncidentStatus = body.seriousHarmRisk
        ? 'assessed_serious'
        : 'assessed_low';
      return write(this.p, ctx, 'm7.privacy_incident.manage', async (tctx) => {
        const sig = await signWith(this.p, tctx, body.esign, 'approved');
        const now = this.p.clock.now();
        const next = await this.store.update<IncidentRow>(tctx, 'm7PrivacyIncident', id, {
          riskAssessment,
          ...extraMeasures,
          seriousHarmRisk: body.seriousHarmRisk,
          responsableConsultedAt: now,
          status: to,
        });
        await audit(this.p, tctx, {
          action: 'sign',
          entity: ref,
          before: { status: cur.status },
          after: { status: to, seriousHarmRisk: body.seriousHarmRisk ?? null, signatureId: sig.id },
        });
        await meetRule(this.p, tctx, ref, 'M7_PRIVACY_INCIDENT_ASSESS', {
          kind: 'document_signed',
          ref: sig.id,
        });
        if (body.seriousHarmRisk) {
          await scheduleRule(this.p, tctx, 'M7_PRIVACY_NOTICE', ref, now, {
            owner: { role: 'privacy_officer' },
          });
          await publish(this.p, tctx, privacyIncidentSeriousHarmAssessed, {
            incidentId: id as UUID,
          });
        }
        return view(next);
      });
    }
    if (action === 'notify') {
      if (cur.status !== 'assessed_serious')
        m7Fail('invalid_transition', { from: cur.status, to: 'notified' });
      await this.assertResponsable(ctx);
      const notices = body.notices ?? [];
      const has = (r: string) => notices.some((n) => n.recipient === r);
      if (!(has('cai') && has('person')) && !body.deferralReason?.trim())
        m7Fail('notices_required');
      for (const n of notices) {
        const v = await this.p.documents.getVersion(ctx, n.documentVersionId);
        if (!v || (v.status !== 'approved' && v.status !== 'signed')) {
          m7Fail('sop_version_not_signed', { versionId: n.documentVersionId });
        }
      }
      return write(this.p, ctx, 'm7.privacy_incident.manage', async (tctx) => {
        const now = this.p.clock.now();
        for (const n of notices) {
          const nid = newId(this.p.clock);
          await this.store.insert(tctx, 'm7PrivacyNotice', {
            id: nid,
            incidentId: id,
            recipient: n.recipient,
            sentAt: now,
            documentVersionId: n.documentVersionId,
            channelSubmissionId: null,
          });
          await audit(this.p, tctx, {
            action: 'create',
            entity: m7Ref('privacy_notice', nid),
            after: { incidentId: id, recipient: n.recipient, viaSubmission: n.viaSubmission },
          });
        }
        const next = await this.store.update<IncidentRow>(tctx, 'm7PrivacyIncident', id, {
          status: 'notified',
          ...(has('cai') ? { caiNoticeAt: now } : {}),
          ...(has('person') ? { personsNoticeAt: now } : {}),
          ...(has('public')
            ? { publicNotice: true, publicNoticeReason: 'avis public (art. 6)' }
            : {}),
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref,
          before: { status: cur.status },
          after: { status: 'notified', recipients: notices.map((n) => n.recipient) },
          reason: body.deferralReason ?? 'avis transmis avec diligence',
        });
        if (has('cai') && has('person')) {
          await meetRule(this.p, tctx, ref, 'M7_PRIVACY_NOTICE', {
            kind: 'manual_with_document',
            ref: `incident:${id}:notified`,
            documentId: notices.find((x) => x.recipient === 'cai')?.documentVersionId as UUID,
          });
        }
        return view(next);
      });
    }
    if (cur.status !== 'assessed_low' && cur.status !== 'notified') {
      m7Fail('invalid_transition', { from: cur.status, to: 'closed' });
    }
    const reg = this.registerEntry(cur);
    if (reg.missing.length > 0) m7Fail('register_incomplete', { missing: reg.missing });
    return this.update(ctx, cur, 'closed', {}, 'CAPA terminées ; registre complet');
  }

  private update(
    ctx: RequestContext,
    cur: IncidentRow,
    to: M7PrivacyIncidentStatus,
    patch: Partial<IncidentRow>,
    reason: string,
  ) {
    return write(this.p, ctx, 'm7.privacy_incident.manage', async (tctx) => {
      const next = await this.store.update<IncidentRow>(tctx, 'm7PrivacyIncident', cur.id, {
        ...patch,
        status: to,
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: this.ref(cur.id),
        before: { status: cur.status },
        after: { status: to },
        reason,
      });
      return view(next);
    });
  }

  /** Présence des 8 éléments du registre (art. 7) ; `notices` exigé si préjudice sérieux. */
  registerEntry(r: IncidentRow): { present: string[]; missing: string[] } {
    const ok: Record<(typeof M7_REGISTER_ELEMENTS)[number], boolean> = {
      infoDescription: r.infoDescription.length > 0,
      circumstances: r.circumstances.length > 0,
      occurredPeriod: r.occurredFrom !== null || r.occurredTo !== null,
      awareAt: r.awareAt instanceof Date,
      affectedCount: r.affectedCount !== null,
      riskAssessment: r.riskAssessment !== null && r.seriousHarmRisk !== null,
      notices:
        r.seriousHarmRisk === false || (r.caiNoticeAt !== null && r.personsNoticeAt !== null),
      measures: r.measures !== null,
    };
    return {
      present: M7_REGISTER_ELEMENTS.filter((k) => ok[k]),
      missing: M7_REGISTER_ELEMENTS.filter((k) => !ok[k]),
    };
  }

  /** Registre d'un incident (8 éléments, sans contenu). */
  async register(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.privacy_incident.read');
    return this.registerEntry(await this.require(id));
  }

  /** Projets d'avis (CAI : 11 éléments ; personnes : 6 éléments), textes en clair (audité). */
  async noticeDrafts(
    ctx: RequestContext,
    id: string,
  ): Promise<{ cai: NoticeDraft; persons: NoticeDraft }> {
    await this.assertResponsable(ctx);
    await this.p.authz.assert(ctx, 'm7.privacy_incident.manage');
    const r = await this.require(id);
    if (r.status !== 'assessed_serious' && r.status !== 'notified') {
      m7Fail('invalid_transition', { from: r.status, to: 'notice_drafts' });
    }
    const plain = await this.decryptAll(ctx, r);
    const lang = ctx.locale === 'en' ? 'en' : 'fr';
    return { cai: caiNoticeDraft(r, plain, lang), persons: personsNoticeDraft(r, plain, lang) };
  }

  private async decryptAll(ctx: RequestContext, r: IncidentRow) {
    const ref = this.ref(r.id);
    const d = (b: Uint8Array | null) =>
      b ? this.p.pii.decrypt(ctx, ref, b, 'export') : Promise.resolve('');
    return {
      infoDescription: await d(r.infoDescription),
      circumstances: await d(r.circumstances),
      riskAssessment: await d(r.riskAssessment),
      measures: await d(r.measures),
    };
  }

  /** `GET /privacy/register/export` : registre complet en CSV (responsable ; audité `export`). */
  async exportRegister(
    ctx: RequestContext,
  ): Promise<{ filename: string; contentType: string; content: string }> {
    await this.p.authz.assert(ctx, 'm7.privacy_register.export');
    const rows = (await this.store.list<IncidentRow>('m7PrivacyIncident')).sort((a, b) =>
      a.number.localeCompare(b.number),
    );
    const header = [
      'number',
      'infoDescription',
      'circumstances',
      'occurredFrom',
      'occurredTo',
      'awareAt',
      'affectedCount',
      'affectedCountApprox',
      'riskAssessment',
      'seriousHarmRisk',
      'caiNoticeAt',
      'personsNoticeAt',
      'measures',
      'status',
      'retentionUntil',
    ];
    const lines = [header.join(';')];
    for (const r of rows) {
      const plain = await this.decryptAll(ctx, r);
      lines.push(
        [
          r.number,
          plain.infoDescription,
          plain.circumstances,
          isoOrNull(r.occurredFrom),
          isoOrNull(r.occurredTo),
          iso(r.awareAt),
          r.affectedCount,
          r.affectedCountApprox,
          plain.riskAssessment,
          r.seriousHarmRisk,
          isoOrNull(r.caiNoticeAt),
          isoOrNull(r.personsNoticeAt),
          plain.measures,
          r.status,
          (isoOrNull(r.retentionUntil) ?? '').slice(0, 10),
        ]
          .map(csv)
          .join(';'),
      );
    }
    await write(this.p, ctx, null, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m7Ref('privacy_notice', newId(this.p.clock)),
        metadata: {
          kind: 'privacy_register',
          rows: rows.length,
          at: iso(this.p.clock.now()) as IsoInstant,
        },
      }),
    );
    return {
      filename: `registre-incidents-${torontoIsoDate(this.p.clock.now())}.csv`,
      contentType: 'text/csv; charset=utf-8',
      content: lines.join('\n') + '\n',
    };
  }
}
