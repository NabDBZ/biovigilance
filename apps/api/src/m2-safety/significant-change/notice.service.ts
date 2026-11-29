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
import type {
  JsonValue,
  Locale,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  m2NoticeCreateBodySchema,
  m2NoticeListQuerySchema,
  m2NoticeSubmitBodySchema,
  safetySignificantChangeConcluded,
  safetySignificantChangeNotified,
} from '@biovigil/contracts/m2';
import type { M6SubmissionPort } from '../adapters/m6/m6-client.js';
import { fillTemplate, loadTemplate } from '../reports/merge-fields.js';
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
  write,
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

/** Plan de signature de l'avis (`approved`, pv_head PSQ). */
export const NOTICE_SIGNATURE_PLAN = [
  { order: 1, meaning: 'approved' as const, assigneeRole: 'pv_head' },
];

/** Champs fusionnés d'un avis (`TPL-M2-SIGCHANGE`). */
export function noticeMergeValues(n: NoticeRecord, extra: { foreignActionNumber?: string } = {}) {
  const actions = (n.plannedActions ?? []) as { action: string; dueDate?: string }[];
  return {
    'notice.number': n.number,
    'substance.inn': n.substanceId,
    'presentations.dins': n.presentationIds.join(', ') || null,
    'notice.conclusion_at': n.conclusionAt,
    'notice.description': n.description,
    'notice.basis': n.basis,
    'notice.clinical_impact': n.clinicalImpact,
    'notice.canadian_assessments': null,
    'notice.planned_actions': actions.length
      ? actions.map((a) => (a.dueDate ? `${a.action} (${a.dueDate})` : a.action)).join(' ; ')
      : null,
    'foreign_action.reference': extra.foreignActionNumber ?? null,
  };
}

/** Service des avis de changement important. */
export class SignificantChangeService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly deps: { m6?: M6SubmissionPort } = {},
  ) {}

  private async require(id: string): Promise<NoticeRecord> {
    const n = await this.store.get('notice', id);
    if (!n || n.deletedAt) fail('NOT_FOUND', 'notice_not_found', { id });
    return n;
  }

  /** `POST /significant-change-notices` (conclusion d'un signal, d'une mesure étrangère, autre). */
  async createFromApi(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2NoticeCreateBodySchema, body);
    return write(this.p, ctx, 'm2.notice.edit', undefined, async (tctx) => {
      const n = await this.create(tctx, {
        substanceId: input.substanceId,
        presentationIds: input.presentationIds,
        origin: input.origin,
        ...(input.refs.reportId ? { reportId: input.refs.reportId } : {}),
        ...(input.refs.signalId ? { signalId: input.refs.signalId } : {}),
        ...(input.refs.foreignActionId ? { foreignActionId: input.refs.foreignActionId } : {}),
        conclusionAt: input.conclusionAt,
        description: input.description,
        basis: input.basis,
        ...(input.clinicalImpact ? { clinicalImpact: input.clinicalImpact } : {}),
      });
      if (input.plannedActions.length) {
        const withActions = { ...n, plannedActions: input.plannedActions as unknown as JsonValue };
        await this.store.update(tctx, 'notice', withActions);
        return noticeView(withActions);
      }
      return noticeView(n);
    });
  }

  /** Contenu de l'avis (`TPL-M2-SIGCHANGE`) : document à signer `approved` par le pv_head. */
  async createDocument(ctx: RequestContext, id: UUID, language: Locale = 'fr') {
    const entity = m2Ref('m2_significant_change_notice', id);
    const n = await this.require(id);
    if (n.documentId) fail('INVALID_STATE', 'notice_document_exists', { id });
    const fa = n.foreignActionId
      ? await this.store.get('foreignAction', n.foreignActionId)
      : undefined;
    const { content } = fillTemplate(
      loadTemplate('TPL-M2-SIGCHANGE', language),
      noticeMergeValues(n, fa ? { foreignActionNumber: fa.number } : {}),
    );
    return write(this.p, ctx, 'm2.notice.edit', { entity }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'correspondence',
        title: `${n.number} — TPL-M2-SIGCHANGE`,
        module: 'm2',
        language,
        classificationCode: 'PV-M2-NOTICES',
        links: [{ entity, role: 'subject' }],
        source: { kind: 'generated', tiptapJson: content as unknown as JsonValue },
        signaturePlanOverride: NOTICE_SIGNATURE_PLAN,
      });
      const next: NoticeRecord = {
        ...n,
        documentId: doc.id,
        status: 'in_review',
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'notice', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        before: { documentId: null, status: n.status },
        after: { documentId: doc.id, status: next.status },
        reason: 'notice_document_created',
      });
      return { documentId: doc.id };
    });
  }

  /**
   * `POST /significant-change-notices/:id/submit` : dépôt via M6 (ESG/REP) **sans le RSA**
   * (REQ-M2-004) : seule la version signée de l'avis est transmise ; le corps n'accepte aucune pièce
   * jointe (schéma strict).
   */
  async submit(ctx: RequestContext, id: UUID, body: unknown) {
    parseInput(m2NoticeSubmitBodySchema, body);
    const entity = m2Ref('m2_significant_change_notice', id);
    await this.p.authz.assert(ctx, 'm2.submission.transmit', { entity });
    const n = await this.require(id);
    if (n.status === 'submitted' || n.status === 'acknowledged') {
      return { submissionId: n.submissionId as UUID };
    }
    if (!n.documentId) fail('INVALID_STATE', 'notice_not_signed', { id });
    const v = (await this.p.documents.get(ctx, n.documentId as UUID)).currentVersion;
    if (v.status !== 'signed') fail('INVALID_STATE', 'notice_not_signed', { id });
    if (n.reportId) {
      const r = await this.store.get('report', n.reportId);
      if (r?.finalVersionId === v.id || r?.documentId === n.documentId) {
        fail('VALIDATION', 'notice_without_asr', { id });
      }
    }
    if (!this.deps.m6) fail('INVALID_STATE', 'm6_not_connected', { id });
    const out = await this.deps.m6.request({
      sourceModule: 'm2',
      sourceRef: `m2:notice:${n.id}`,
      sourceEntity: entity,
      authority: 'HC_MHPD',
      documentVersionIds: [v.id],
      ...(n.deadlineId ? { deadlineId: n.deadlineId as UUID } : {}),
    });
    return write(this.p, ctx, 'm2.submission.transmit', { entity }, async (tctx) => {
      const now = nowIso(this.p.clock);
      const current = await this.require(id);
      await this.store.update(tctx, 'notice', {
        ...current,
        submissionId: out.submissionId,
        status: 'submitted',
        updatedAt: now,
      });
      await audit(this.p, tctx, {
        action: 'submit',
        entity,
        after: { submissionId: out.submissionId, documentVersionIds: [v.id] },
      });
      await publish(this.p, tctx, safetySignificantChangeNotified, {
        noticeId: id,
        submissionId: out.submissionId,
        submittedAt: now,
      });
      // Avis combiné : la mesure étrangère liée est satisfaite par la même soumission.
      if (current.foreignActionId) {
        const fa = await this.store.get('foreignAction', current.foreignActionId);
        if (fa && fa.combinedWithSigChange && !fa.submissionId) {
          await this.store.update(tctx, 'foreignAction', {
            ...fa,
            submissionId: out.submissionId,
            submittedAt: now,
            status: fa.followUpDecisionPending ? 'follow_up_pending' : 'submitted',
            updatedAt: now,
          });
        }
      }
      return { submissionId: out.submissionId };
    });
  }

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
