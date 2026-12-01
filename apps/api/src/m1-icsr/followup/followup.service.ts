/**
 * Suivis (lot M1-25, REQ-M1-014, REQ-M1-015, REQ-M1-027) : demandes de renseignements (lettre FR/EN
 * par gabarit et codes de questions), relances (tentatives à J+3, J+14, J+28 depuis le jour 0,
 * `M1_INT_FOLLOWUP_ATTEMPTS`), réponse, absence de réponse et **arrêt justifié** (motif obligatoire,
 * chaque tentative et la décision d'arrêter sont tracées). Priorités : 1) graves et imprévus,
 * 2) graves et prévus, 3) non graves et imprévus ; un cas non grave et prévu ne fait pas l'objet
 * d'un suivi actif. Un renseignement reçu devient une version `followup` (nouveau jour 0 s'il est
 * important) ou `amendment` (aucun jour 0) du cas (`CaseService`).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { followUpCreateBodySchema, followUpUpdateBodySchema } from '@biovigil/contracts/m1';
import type { z } from 'zod';
import type { CaseService } from '../cases/case.service.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  parseInput,
  write,
  type M1Platform,
} from '../common/platform.js';
import { followupAttemptDates } from '../deadlines/m1-deadlines.service.js';
import type { CaseRecord } from '../store/model.js';
import { renderFollowUpLetter } from './letters.js';
import type { FollowUpRecord, FollowUpStore } from './store.js';

type CreateBody = z.infer<typeof followUpCreateBodySchema>;
type UpdateBody = z.infer<typeof followUpUpdateBodySchema>;

/** Dépôt de la lettre dans le dépôt documentaire de M0 (port, doublure en test). */
export interface FollowUpLetterSink {
  deposit(
    ctx: RequestContext,
    input: { bytes: Uint8Array; filename: string; title: string; caseId: UUID },
  ): Promise<{ documentVersionId: UUID }>;
}

/** Type de tâche d'une demande de suivi échue. */
export const FOLLOWUP_TASK_TYPE = 'm1.followup_attempt_due';
/** Nombre maximal de tentatives planifiées (J+3, J+14, J+28). */
export const FOLLOWUP_MAX_ATTEMPTS = 3;

/** Priorité d'un cas pour le suivi actif (REQ-M1-014) : 1 la plus haute ; `undefined` : aucun suivi actif. */
export function followUpPriority(c: Pick<CaseRecord, 'isSerious' | 'isUnexpectedAnySuspect'>) {
  if (c.isSerious && c.isUnexpectedAnySuspect) return 1;
  if (c.isSerious) return 2;
  if (c.isUnexpectedAnySuspect) return 3;
  return undefined;
}

/** Service des suivis. */
export class FollowUpService {
  constructor(
    private readonly p: M1Platform,
    private readonly cases: CaseService,
    private readonly store: FollowUpStore,
    private readonly letters?: FollowUpLetterSink,
  ) {}

  /** `GET /cases/{id}/follow-ups` : tentatives et priorité du cas. */
  async list(ctx: RequestContext, caseId: UUID) {
    await this.p.authz.assert(ctx, 'm1.case.read', { entity: m1Ref('icsr_case', caseId) });
    const c = await this.cases.requireCase(caseId);
    return {
      priority: followUpPriority(c) ?? null,
      items: (await this.store.listForCase(caseId)).map((r) => this.view(r)),
    };
  }

  private view(r: FollowUpRecord) {
    return {
      id: r.id,
      caseId: r.caseId,
      attemptNo: r.attemptNo,
      channel: r.channel,
      questionCodes: r.questionCodes,
      ...(r.documentVersionId ? { documentVersionId: r.documentVersionId } : {}),
      plannedAt: r.plannedAt,
      ...(r.sentAt ? { sentAt: r.sentAt } : {}),
      ...(r.dueAt ? { dueAt: r.dueAt } : {}),
      ...(r.answeredAt ? { answeredAt: r.answeredAt } : {}),
      status: r.status,
      ...(r.stopReason ? { stopReason: r.stopReason } : {}),
    };
  }

  /** `POST /cases/{id}/follow-ups` : planifie une demande (ou une relance) et génère la lettre. */
  async create(ctx: RequestContext, caseId: UUID, input: unknown) {
    const body = parseInput<CreateBody>(followUpCreateBodySchema, input);
    return write(
      this.p,
      ctx,
      'm1.followup.manage',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const c = await this.cases.requireCase(caseId);
        if (c.status === 'nullified' || c.status === 'nullification_pending') {
          fail('INVALID_STATE', 'case_nullified');
        }
        if (followUpPriority(c) === undefined) fail('INVALID_STATE', 'followup_not_required');
        const prior = await this.store.listForCase(caseId);
        if (prior.some((r) => r.status === 'planned' || r.status === 'sent')) {
          fail('CONFLICT', 'followup_open_attempt');
        }
        if (prior.some((r) => r.status === 'answered' || r.status === 'closed')) {
          // Après une réponse ou un arrêt, une nouvelle série n'est ouverte que sur un nouveau jour 0.
          if (prior.at(-1)?.status === 'closed') fail('INVALID_STATE', 'followup_stopped');
        }
        const attemptNo = (prior.at(-1)?.attemptNo ?? 0) + 1;
        if (attemptNo > FOLLOWUP_MAX_ATTEMPTS) fail('INVALID_STATE', 'followup_max_attempts');
        const now = nowIso(this.p.clock);
        const st = await this.cases.state(caseId);
        const day0 = st.version.day0At ?? c.day0At;
        const dueAt = followupAttemptDates(day0)[attemptNo - 1];
        const rec: FollowUpRecord = {
          id: newId(this.p.clock),
          caseId,
          ...(body.reporterId ? { reporterRef: body.reporterId } : {}),
          attemptNo,
          channel: body.channel,
          questionCodes: body.questionCodes,
          templateKey: body.templateKey,
          language: body.language,
          plannedAt: body.plannedAt ?? now,
          ...(dueAt ? { dueAt } : {}),
          status: 'planned',
        };
        const letter = renderFollowUpLetter({
          language: body.language,
          templateKey: body.templateKey,
          caseNumber: c.caseNumber,
          attemptNo,
          questionCodes: body.questionCodes,
        });
        if (this.letters) {
          const dep = await this.letters.deposit(ctx, {
            bytes: new TextEncoder().encode(letter.text),
            filename: `${c.caseNumber}-suivi-${attemptNo}-${body.language}.txt`,
            title: letter.title,
            caseId,
          });
          rec.documentVersionId = dep.documentVersionId;
        }
        await this.store.save(tctx, rec);
        await audit(this.p, tctx, {
          action: 'create',
          entity: m1Ref('icsr_follow_up_request', rec.id),
          after: this.view(rec),
          reason: `followup_attempt_${attemptNo}`,
          metadata: { caseId, priority: followUpPriority(c) ?? null, language: body.language },
        });
        return { ...this.view(rec), letter };
      },
    );
  }

  /** `PATCH /follow-ups/{id}` : envoi, réponse, absence de réponse ou arrêt justifié. */
  async update(ctx: RequestContext, id: UUID, input: unknown) {
    const body = parseInput<UpdateBody>(followUpUpdateBodySchema, input);
    return write(this.p, ctx, 'm1.followup.manage', undefined, async (tctx) => {
      const rec = await this.store.get(id);
      if (!rec) fail('NOT_FOUND', 'followup_not_found', { followUpId: id });
      const next = this.transition(rec, body);
      await this.store.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m1Ref('icsr_follow_up_request', id),
        before: this.view(rec),
        after: this.view(next),
        reason: body.stopReason ?? `followup_${body.status}`,
        metadata: { caseId: rec.caseId, attemptNo: rec.attemptNo },
      });
      if (body.status === 'no_answer' && next.attemptNo >= FOLLOWUP_MAX_ATTEMPTS) {
        await this.escalate(tctx, next);
      }
      return this.view(next);
    });
  }

  private transition(rec: FollowUpRecord, body: UpdateBody): FollowUpRecord {
    const allowed: Record<FollowUpRecord['status'], readonly UpdateBody['status'][]> = {
      planned: ['sent', 'closed'],
      sent: ['answered', 'no_answer', 'closed'],
      answered: [],
      no_answer: ['closed'],
      closed: [],
    };
    if (!allowed[rec.status].includes(body.status)) {
      fail('INVALID_STATE', 'followup_transition', { from: rec.status, to: body.status });
    }
    if (Date.parse(body.at) > this.p.clock.now().getTime()) fail('VALIDATION', 'at_in_future');
    const next: FollowUpRecord = { ...rec, status: body.status };
    if (body.status === 'sent') next.sentAt = body.at;
    if (body.status === 'answered') next.answeredAt = body.at;
    if (body.status === 'closed') next.stopReason = body.stopReason as string;
    return next;
  }

  /** Dernière tentative sans réponse : tâche de décision d'arrêter (ou de poursuivre) le suivi. */
  private async escalate(tctx: TxRequestContext, rec: FollowUpRecord): Promise<void> {
    const c = await this.cases.requireCase(rec.caseId);
    await this.p.tasks.create(tctx, {
      type: FOLLOWUP_TASK_TYPE,
      entity: m1Ref('icsr_case', rec.caseId),
      titleParams: { caseNumber: c.caseNumber, attemptNo: rec.attemptNo },
      assigneeRole: 'pv_specialist',
      priority: 'normal',
    });
  }

  /**
   * Renseignement reçu : version `followup` (important : nouveau jour 0, REQ-M1-014) ou `amendment`
   * (sans renseignement nouveau : aucun jour 0, REQ-M1-015) du cas, et clôture de la tentative.
   */
  async recordReceived(
    ctx: RequestContext,
    id: UUID,
    input: {
      significantNewInfo: boolean;
      receivedAt: string;
      changeSummary: string;
    },
  ) {
    const rec = await this.store.get(id);
    if (!rec) fail('NOT_FOUND', 'followup_not_found', { followUpId: id });
    const st = await this.cases.createVersion(ctx, rec.caseId, {
      kind: input.significantNewInfo ? 'followup' : 'amendment',
      significantNewInfo: input.significantNewInfo,
      latestInfoAt: input.receivedAt,
      changeSummary: input.changeSummary,
    });
    if (rec.status === 'sent') {
      await this.update(ctx, id, { status: 'answered', at: input.receivedAt });
    }
    return { caseId: rec.caseId, versionNo: st.version.versionNo, kind: st.version.kind };
  }
}
