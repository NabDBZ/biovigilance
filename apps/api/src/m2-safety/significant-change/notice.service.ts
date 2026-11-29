/**
 * Avis de changement important (M2 §3.4 ; REQ-M2-003, 004 ; QO-15) : création de l'avis dès la
 * conclusion « changement important » (RSA, signal ou mesure étrangère), **sans attendre la fin du
 * RSA**, avec l'échéance `M2_HC_SIG_CHANGE_NOTIFY` (« sans tarder » = 72 h depuis l'heure de la
 * conclusion, heures réelles) et l'événement `safety.significant_change.concluded`.
 *
 * Socle posé par le lot M2-08 (création depuis un RSA) ; la soumission (sans RSA joint), l'avis
 * combiné et les écrans relèvent du lot M2-17.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { m2NoticeListQuerySchema, safetySignificantChangeConcluded } from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  easternYear,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  type M2Platform,
} from '../common/platform.js';
import type { NoticeRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

/** Entrée de création d'un avis. */
export interface NoticeInput {
  substanceId: string;
  presentationIds: string[];
  origin: NoticeRecord['origin'];
  reportId?: string;
  signalId?: string;
  foreignActionId?: string;
  conclusionAt: string;
  description: string;
  basis: string;
  clinicalImpact?: string;
}

/** Vue d'un avis (contrat `m2NoticeSchema`). */
export function noticeView(n: NoticeRecord) {
  return {
    id: n.id,
    number: n.number,
    substanceId: n.substanceId,
    presentationIds: n.presentationIds,
    origin: n.origin,
    reportId: n.reportId,
    signalId: n.signalId,
    foreignActionId: n.foreignActionId,
    conclusionAt: n.conclusionAt,
    description: n.description,
    basis: n.basis,
    clinicalImpact: n.clinicalImpact,
    plannedActions: (n.plannedActions ?? []) as { action: string; dueDate?: string }[],
    documentId: n.documentId,
    submissionId: n.submissionId,
    status: n.status,
    deadlineId: n.deadlineId,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

/** Service des avis de changement important. */
export class SignificantChangeService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  /** Crée l'avis et son échéance de 72 h (dans la transaction de la conclusion). */
  async create(tctx: TxRequestContext, input: NoticeInput): Promise<NoticeRecord> {
    const now = nowIso(this.p.clock);
    const id = newId(this.p.clock);
    const deadline = await this.p.deadlines.schedule(tctx, {
      rule: 'M2_HC_SIG_CHANGE_NOTIFY',
      entity: m2Ref('m2_significant_change_notice', id),
      day0: easternDate(input.conclusionAt),
      day0At: input.conclusionAt,
      owner: { role: 'pv_head' },
    });
    const rec: NoticeRecord = {
      id,
      number: await this.store.nextNumber(tctx, 'SCN', easternYear(this.p.clock)),
      substanceId: input.substanceId,
      presentationIds: input.presentationIds,
      origin: input.origin,
      reportId: input.reportId ?? null,
      signalId: input.signalId ?? null,
      foreignActionId: input.foreignActionId ?? null,
      conclusionAt: input.conclusionAt,
      description: input.description,
      basis: input.basis,
      clinicalImpact: input.clinicalImpact ?? null,
      plannedActions: [],
      documentId: null,
      submissionId: null,
      status: 'draft',
      deadlineId: deadline.id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'notice', rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m2Ref('m2_significant_change_notice', id),
      after: noticeView(rec) as JsonValue,
    });
    await publish(this.p, tctx, safetySignificantChangeConcluded, {
      noticeId: id,
      substanceId: rec.substanceId as UUID,
      origin: rec.origin,
      conclusionAt: rec.conclusionAt,
      dueAt: deadline.dueAt,
    });
    return rec;
  }

  async list(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2NoticeListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.report.read');
    const all = await this.store.find('notice', {
      ...(q.status ? { status: q.status } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
    });
    return paginate(all.map(noticeView), q);
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.report.read');
    const n = await this.store.get('notice', id);
    if (!n || n.deletedAt) fail('NOT_FOUND', 'notice_not_found', { id });
    return noticeView(n);
  }
}
