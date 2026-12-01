/**
 * Questions aux autorités (écran E13 ; §3.3 `M5AuthorityQuestion` : `draft` → `sent` →
 * `answered` → `closed`). La réponse écrite est jointe pour `answered` (document M0) ;
 * `homologation.authority_question.answered` est publié. Aucune PII : le contact est l'adresse
 * générique de l'autorité. Les questions D-1 à D-13 de [R1] sont chargées par l'import (M5-29b).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  homologationAuthorityQuestionAnswered,
  m5AuthorityQuestionBodySchema,
  m5AuthorityQuestionPatchBodySchema,
} from '@biovigil/contracts/m5';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { AuthorityQuestionRow, M5Store } from '../store/store.js';

const NEXT: Record<string, string[]> = {
  draft: ['sent'],
  sent: ['answered'],
  answered: ['closed'],
  closed: [],
};

/** Vue (contrat `m5AuthorityQuestionSchema`). */
export function questionView(q: AuthorityQuestionRow) {
  return {
    id: q.id,
    code: q.code,
    authority: q.authority,
    contact: q.contact,
    question: q.question,
    status: q.status,
    sentAt: q.sentAt?.toISOString() ?? null,
    answeredAt: q.answeredAt?.toISOString() ?? null,
    answerSummary: q.answerSummary,
    answerDocumentId: q.answerDocumentId,
    blockingMilestoneIds: q.blockingMilestoneIds,
  };
}

/** Service des questions aux autorités. */
export class QuestionService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
  ) {}

  async list(ctx: RequestContext) {
    await read(this.p, ctx, 'm5.authorization.read');
    const rows = (await this.store.authorityQuestions.list()).sort((a, b) =>
      a.code.localeCompare(b.code, 'fr', { numeric: true }),
    );
    return { items: rows.map(questionView), total: rows.length };
  }

  async get(ctx: RequestContext, id: string) {
    await read(this.p, ctx, 'm5.authorization.read');
    const q = await this.store.authorityQuestions.get(id);
    if (!q) fail('NOT_FOUND', 'question_not_found', { id });
    return questionView(q);
  }

  async create(ctx: RequestContext, body: unknown) {
    const b = parseInput(m5AuthorityQuestionBodySchema, body);
    return write(this.p, ctx, 'm5.question.manage', undefined, async (tctx) => {
      if ((await this.store.authorityQuestions.list({ code: b.code })).length) {
        fail('CONFLICT', 'question_code_exists', { code: b.code });
      }
      const q: AuthorityQuestionRow = {
        id: newId(this.p.clock),
        code: b.code,
        authority: b.authority,
        contact: null,
        question: b.question,
        status: 'draft',
        sentAt: null,
        answeredAt: null,
        answerSummary: null,
        answerDocumentId: null,
        blockingMilestoneIds: b.blockingMilestoneIds,
      };
      await this.store.authorityQuestions.save(tctx, q);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m5Ref('authority_question', q.id),
        after: { code: q.code, authority: q.authority },
      });
      return questionView(q);
    });
  }

  async patch(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5AuthorityQuestionPatchBodySchema, body);
    const entity = m5Ref('authority_question', id);
    return write(this.p, ctx, 'm5.question.manage', { entity }, async (tctx) => {
      const q = await this.store.authorityQuestions.get(id);
      if (!q) fail('NOT_FOUND', 'question_not_found', { id });
      const now = this.p.clock.now();
      const next: AuthorityQuestionRow = { ...q };
      if (b.status && b.status !== q.status) {
        if (!NEXT[q.status]?.includes(b.status)) {
          fail('INVALID_STATE', 'question_transition', { from: q.status, to: b.status });
        }
        next.status = b.status;
        if (b.status === 'sent') next.sentAt = b.sentAt ? new Date(b.sentAt) : now;
        if (b.status === 'answered') {
          next.answeredAt = b.answeredAt ? new Date(b.answeredAt) : now;
          next.answerDocumentId = b.answerDocumentId ?? null;
        }
      }
      if (b.answerSummary !== undefined) next.answerSummary = b.answerSummary;
      await this.store.authorityQuestions.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { status: q.status },
        after: {
          status: next.status,
          ...(next.answerDocumentId ? { answerDocumentId: next.answerDocumentId } : {}),
        },
      });
      if (q.status !== 'answered' && next.status === 'answered') {
        await publish(this.p, tctx, homologationAuthorityQuestionAnswered, {
          questionId: id as UUID,
          occurredAt: now.toISOString(),
          actorId: ctx.actor.id,
        });
      }
      return questionView(next);
    });
  }
}
