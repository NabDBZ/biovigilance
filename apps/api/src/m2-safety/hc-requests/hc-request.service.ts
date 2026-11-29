/**
 * Demandes de Santé Canada (lot M2-09 ; M2 §3.2 ; REQ-M2-005, 011, 031) : registre, compte à
 * rebours (règles `M2_HC_*_DUE` en forme `explicit`), échéance de la lettre ou **provisoire**
 * (`m2.hc_request.provisional_days` = 30 j, à confirmer) avec tâche « obtenir la date », avertissement
 * « moins de 30 jours » sans risque grave et imminent avec tâche « répondre à la lettre (occasion
 * d'être entendu) » (C.01.019(3)), escalade immédiate à moins de 10 jours, lien vers le rapport et
 * création d'un RSSP (`POST /reports`, type `irsr`).
 *
 * Changement d'échéance : le contrat `DeadlineService` ne permet pas de déplacer une échéance
 * `explicit` ; une échéance plus proche est planifiée en plus (la plus proche fait foi), une
 * échéance plus lointaine laisse l'échéance en cours (valeur prudente). Demande de contrat
 * `2026-11-29-m2-echeance-explicite-modifiable`.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  M2_HC_REQUEST_PROVISIONAL_DAYS,
  M2_IRSR_IMMEDIATE_ESCALATION_DAYS,
  M2_IRSR_SHORT_NOTICE_WARNING_DAYS,
  m2HcRequestCreateBodySchema,
  m2HcRequestLinkReportBodySchema,
  m2HcRequestListQuerySchema,
  m2HcRequestPatchBodySchema,
  m2ReportCreateBodySchema,
  safetyHcRequestReceived,
  type M2HcRequestType,
  addMonthsToDate,
} from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  easternYear,
  endOfEasternDay,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  write,
  type M2Platform,
} from '../common/platform.js';
import { M2_RETENTION_YEARS } from '../reports/scheduler/asr-scheduler.js';
import { reportView } from '../reports/views.js';
import type { HcRequestRecord, ReportRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

const DAY_MS = 86_400_000;
const reqRef = (id: string) => m2Ref('m2_hc_request', id);

/** Règle d'échéance selon le type de demande (§6). */
export function hcRequestRule(type: M2HcRequestType): string {
  switch (type) {
    case 'irsr_request':
      return 'M2_HC_IRSR_DUE';
    case 'case_report_forms_request':
      return 'M2_HC_CASE_FORMS_DUE';
    case 'vanessa_21_1_information':
    case 'vanessa_21_2_label':
    case 'vanessa_21_31_assessment':
    case 'vanessa_21_32_study':
      return 'M2_HC_VANESSA_ORDER_DUE';
    case 'rmp_clarification':
      return 'M2_HC_RMP_CLARIFICATION';
    default:
      // RSA sur demande ; PGR, CRPS et autres demandes datées par la lettre : même forme explicite.
      return 'M2_HC_ASR_REQUEST_DUE';
  }
}

/** Délai provisoire (jours) si la lettre ne donne pas de date. */
function provisionalDays(type: M2HcRequestType): number {
  // Clarification de PGR : borne prudente de la fourchette 15-30 j (§6).
  return type === 'rmp_clarification' ? 15 : M2_HC_REQUEST_PROVISIONAL_DAYS;
}

/** Jours entre la réception et l'échéance. */
function noticeDays(r: Pick<HcRequestRecord, 'receivedAt' | 'dueAt'>): number | null {
  return r.dueAt ? (Date.parse(r.dueAt) - Date.parse(r.receivedAt)) / DAY_MS : null;
}

/** Avertissement « moins de 30 jours » sans risque grave et imminent (REQ-M2-011). */
export function shortNoticeWarning(r: HcRequestRecord): boolean {
  const d = noticeDays(r);
  return (
    r.type === 'irsr_request' &&
    !r.seriousImminentRisk &&
    d !== null &&
    d < M2_IRSR_SHORT_NOTICE_WARNING_DAYS
  );
}

/** Vue d'une demande (contrat `m2HcRequestSchema`). */
export function hcRequestView(r: HcRequestRecord) {
  return {
    id: r.id,
    number: r.number,
    type: r.type,
    legalBasis: r.legalBasis,
    letterAttachmentId: r.letterAttachmentId,
    letterDate: r.letterDate,
    receivedAt: r.receivedAt,
    substanceId: r.substanceId,
    presentationIds: r.presentationIds,
    scope: r.scope,
    requestedFormat: r.requestedFormat,
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    dueAt: r.dueAt,
    dueIsProvisional: r.dueIsProvisional,
    seriousImminentRisk: r.seriousImminentRisk,
    shortNoticeWarning: shortNoticeWarning(r),
    hearingCommentsSentAt: r.hearingCommentsSentAt,
    status: r.status,
    deadlineId: r.deadlineId,
    submissionId: r.submissionId,
    closedAt: r.closedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Service des demandes de Santé Canada. */
export class HcRequestService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  private async require(id: string): Promise<HcRequestRecord> {
    const r = await this.store.get('hcRequest', id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'hc_request_not_found', { id });
    return r;
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2HcRequestListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.hc_request.read');
    const all = await this.store.find('hcRequest', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
    });
    return paginate(
      all.sort((a, b) => ((a.dueAt ?? '') < (b.dueAt ?? '') ? -1 : 1)).map(hcRequestView),
      q,
    );
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.hc_request.read');
    const r = await this.require(id);
    return { ...hcRequestView(r), deadlines: await this.p.deadlines.listForEntity(reqRef(id)) };
  }

  /** Enregistre une demande ; jour 0 = date et heure de réception. */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2HcRequestCreateBodySchema, body);
    return write(this.p, ctx, 'm2.hc_request.manage', undefined, async (tctx) => {
      const id = newId(this.p.clock);
      const now = nowIso(this.p.clock);
      const provisional = !input.dueAt;
      const day0 = easternDate(input.receivedAt);
      const dueAt =
        input.dueAt ??
        endOfEasternDay(
          new Date(Date.parse(`${day0}T12:00:00Z`) + provisionalDays(input.type) * DAY_MS)
            .toISOString()
            .slice(0, 10),
        );
      const deadline = await this.p.deadlines.schedule(tctx, {
        rule: hcRequestRule(input.type),
        entity: reqRef(id),
        day0,
        day0At: input.receivedAt,
        dueAt,
        owner: { role: 'pv_head' },
        day0Evidence: {
          documentId: input.letterAttachmentId,
          note: provisional ? 'échéance provisoire (lettre sans date)' : 'échéance de la lettre',
        },
      });
      const rec: HcRequestRecord = {
        id,
        number: await this.store.nextNumber(tctx, 'HCR', easternYear(this.p.clock)),
        type: input.type,
        legalBasis: input.legalBasis,
        letterAttachmentId: input.letterAttachmentId,
        letterDate: input.letterDate,
        receivedAt: input.receivedAt,
        substanceId: input.substanceId ?? null,
        presentationIds: input.presentationIds,
        scope: input.scope,
        requestedFormat: input.requestedFormat ?? null,
        periodStart: input.periodStart ?? null,
        periodEnd: input.periodEnd ?? null,
        dueAt,
        dueIsProvisional: provisional,
        seriousImminentRisk: input.seriousImminentRisk,
        hearingCommentsSentAt: null,
        status: provisional ? 'received' : 'due_date_set',
        deadlineId: deadline.id,
        submissionId: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'hcRequest', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: reqRef(id),
        after: hcRequestView(rec) as JsonValue,
      });
      await this.followUpTasks(tctx, rec);
      await publish(this.p, tctx, safetyHcRequestReceived, {
        hcRequestId: id as UUID,
        type: rec.type,
        legalBasis: rec.legalBasis,
        dueAt,
        dueIsProvisional: provisional,
      });
      return hcRequestView(rec);
    });
  }

  /** Tâches de suivi : date à obtenir, occasion d'être entendu, escalade immédiate. */
  private async followUpTasks(tctx: TxRequestContext, r: HcRequestRecord): Promise<void> {
    const entity = reqRef(r.id);
    const deadlineId = r.deadlineId as UUID;
    if (r.dueIsProvisional) {
      await this.p.tasks.create(tctx, {
        type: 'm2.hc_request.obtain_due_date',
        entity,
        assigneeRole: 'regulatory_affairs',
        deadlineId,
        ...(r.dueAt ? { dueAt: r.dueAt } : {}),
        priority: 'high',
      });
    }
    if (shortNoticeWarning(r)) {
      await this.p.tasks.create(tctx, {
        type: 'm2.hc_request.respond_hearing',
        entity,
        assigneeRole: 'pv_head',
        deadlineId,
        ...(r.dueAt ? { dueAt: r.dueAt } : {}),
        priority: 'high',
      });
    }
    const d = noticeDays(r);
    const vanessa = r.type.startsWith('vanessa_');
    if ((d !== null && d < M2_IRSR_IMMEDIATE_ESCALATION_DAYS) || vanessa) {
      await this.p.tasks.create(tctx, {
        type: 'm2.hc_request.escalation',
        entity,
        assigneeRole: 'pv_head',
        deadlineId,
        ...(r.dueAt ? { dueAt: r.dueAt } : {}),
        priority: 'critical',
      });
    }
  }

  /** `PATCH /hc-requests/:id` (échéance, risque grave et imminent, statut, commentaires). */
  async patch(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2HcRequestPatchBodySchema, body);
    return write(this.p, ctx, 'm2.hc_request.manage', { entity: reqRef(id) }, async (tctx) => {
      const r = await this.require(id);
      const next: HcRequestRecord = {
        ...r,
        ...(input.seriousImminentRisk !== undefined
          ? { seriousImminentRisk: input.seriousImminentRisk }
          : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.hearingCommentsSentAt
          ? { hearingCommentsSentAt: input.hearingCommentsSentAt }
          : {}),
        updatedAt: nowIso(this.p.clock),
      };
      if (input.dueAt && input.dueAt !== r.dueAt) {
        next.dueAt = input.dueAt;
        next.dueIsProvisional = false;
        if (!input.status && r.status === 'received') next.status = 'due_date_set';
        const current = r.deadlineId
          ? (await this.p.deadlines.listForEntity(reqRef(id))).find((d) => d.id === r.deadlineId)
          : undefined;
        if (!current || Date.parse(input.dueAt) < Date.parse(current.dueAt)) {
          // Échéance plus proche : planifiée en plus (la plus proche fait foi), jour 0 = date de
          // la lettre. Si le moteur rend l'échéance existante (même jour 0), une tâche critique
          // porte la date confirmée (demande de contrat : échéance explicite modifiable).
          const d = await this.p.deadlines.schedule(tctx, {
            rule: hcRequestRule(r.type),
            entity: reqRef(id),
            day0: r.letterDate,
            dueAt: input.dueAt,
            owner: { role: 'pv_head' },
            day0Evidence: { note: 'échéance confirmée par Santé Canada' },
          });
          if (d.id !== current?.id) next.deadlineId = d.id;
          else {
            await this.p.tasks.create(tctx, {
              type: 'm2.hc_request.escalation',
              entity: reqRef(id),
              assigneeRole: 'pv_head',
              dueAt: input.dueAt,
              priority: 'critical',
            });
          }
        }
      }
      if (input.status === 'closed') next.closedAt = nowIso(this.p.clock);
      await this.store.update(tctx, 'hcRequest', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: reqRef(id),
        before: hcRequestView(r) as JsonValue,
        after: hcRequestView(next) as JsonValue,
        reason: input.dueAt ? 'due_date_changed' : 'hc_request_updated',
      });
      return hcRequestView(next);
    });
  }

  /** `POST /hc-requests/:id/link-report` : lie un RSA final ou un RSSP. */
  async linkReport(ctx: RequestContext, id: UUID, body: unknown) {
    const { reportId } = parseInput(m2HcRequestLinkReportBodySchema, body);
    return write(this.p, ctx, 'm2.hc_request.manage', { entity: reqRef(id) }, async (tctx) => {
      const req = await this.require(id);
      const r = await this.store.get('report', reportId);
      if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId });
      if (req.substanceId && req.substanceId !== r.substanceId) {
        fail('VALIDATION', 'hc_request_other_substance', { reportId });
      }
      const now = nowIso(this.p.clock);
      const linked: ReportRecord = {
        ...r,
        hcRequestId: id,
        ...(r.status === 'final' ? { status: 'submission_pending' as const } : {}),
        updatedAt: now,
      };
      await this.store.update(tctx, 'report', linked);
      const next: HcRequestRecord = {
        ...req,
        status:
          req.status === 'received' || req.status === 'due_date_set' ? 'in_progress' : req.status,
        updatedAt: now,
      };
      await this.store.update(tctx, 'hcRequest', next);
      await audit(this.p, tctx, {
        action: 'link',
        entity: reqRef(id),
        after: { reportId, reportStatus: linked.status },
      });
      return hcRequestView(next);
    });
  }

  /** `POST /reports` : RSSP créé pour une demande `irsr_request`. */
  async createIrsr(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2ReportCreateBodySchema, body);
    return write(this.p, ctx, 'm2.report.edit', undefined, async (tctx) => {
      const req = await this.require(input.hcRequestId);
      if (req.type !== 'irsr_request') fail('VALIDATION', 'hc_request_not_irsr', { id: req.id });
      if (input.periodEnd < input.periodStart) fail('VALIDATION', 'period_inverted');
      const now = nowIso(this.p.clock);
      const rec: ReportRecord = {
        id: newId(this.p.clock),
        number: await this.store.nextNumber(tctx, 'IRSR', easternYear(this.p.clock)),
        type: 'irsr',
        scheduleId: null,
        substanceId: input.substanceId,
        presentationIds: input.presentationIds,
        format: input.format,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        dataLockedAt: null,
        status: 'scheduled',
        documentId: null,
        finalVersionId: null,
        noteToReviewerVersionId: null,
        rsiDocumentVersionId: null,
        licensorPbrerAttachmentId: null,
        foreignReviewAttachmentIds: [],
        sigChangeConclusion: 'pending',
        sigChangeRationale: null,
        language: 'fr',
        hcRequestId: req.id,
        submissionId: null,
        retentionUntil: addMonthsToDate(easternDate(now), M2_RETENTION_YEARS * 12),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'report', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m2Ref('m2_periodic_report', rec.id),
        after: { number: rec.number, hcRequestId: req.id },
      });
      if (req.status === 'received' || req.status === 'due_date_set') {
        await this.store.update(tctx, 'hcRequest', {
          ...req,
          status: 'in_progress',
          updatedAt: now,
        });
      }
      return reportView(rec);
    });
  }
}
