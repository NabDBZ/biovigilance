/**
 * Tri (lot M3-08 pour le niveau 1, M3-09 pour le niveau 2) — spec §3.1 étapes 6, 7 et 9, §3.6 :
 * - file de travail par paire article × substance, triée par âge, avec l'échéance
 *   `M3_LIT_L1_SCREEN` ; une notice `duplicate_prior` déjà triée n'y revient pas, une notice
 *   `updated_prior` y revient ; un désaccord du contrôle qualité la remet en file (réexamen) ;
 * - décision L1 (`not_relevant` avec motif, `relevant_aggregate`, `potential_icsr`,
 *   `needs_full_text`), une à une ou par lot ; la décision précédente est remplacée
 *   (`supersededById`) ; `literature.article.screened` ;
 * - `potential_icsr` / `needs_full_text` : échéance `M3_LIT_FULLTEXT_REQUEST` ; `potential_icsr`
 *   (résumé suffisant) : échéance `M3_LIT_L2_REVIEW`.
 *
 * REQ-M3-006, REQ-M3-007, REQ-M3-010.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  literatureArticleScreened,
  m3ScreeningBodySchema,
  type M3ScreenLevel,
} from '@biovigil/contracts/m3';
import { meetM3, openDeadlines, scheduleM3 } from '../../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  publish,
  todayHe,
  write,
  type M3Platform,
} from '../../common/platform.js';
import type { ArticleService } from '../../articles/article.service.js';
import type { ArticleRow, CriteriaEntry, ScreeningRow } from '../../store/model.js';
import type { M3Store } from '../../store/store.js';

/** Élément de la file de tri. */
export interface QueueItem {
  articleId: UUID;
  substanceId: UUID;
  level: M3ScreenLevel;
  title: string;
  firstRetrievedAt: IsoInstant;
  dueAt: IsoInstant | null;
  dedupeStatus: 'new' | 'duplicate_in_run' | 'duplicate_prior' | 'updated_prior';
}

const articleRef = (id: UUID) => m3Ref('m3_article', id);

/** Décision courante (non remplacée) d'un niveau. */
export function current(
  list: readonly ScreeningRow[],
  level: M3ScreenLevel,
): ScreeningRow | undefined {
  return list
    .filter((s) => s.level === level && s.supersededById === null)
    .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))[0];
}

/** Service du tri. */
export class ScreeningService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly articles: ArticleService,
  ) {}

  /** Tris d'une paire article × substance. */
  async screeningsOf(articleId: UUID, substanceId: UUID): Promise<ScreeningRow[]> {
    return this.store.list('screenings', { articleId, substanceId });
  }

  /** Vrai si la paire attend une décision L1. */
  async needsL1(
    article: ArticleRow,
    substanceId: UUID,
  ): Promise<{ needed: boolean; status: QueueItem['dedupeStatus'] }> {
    const hits = (await this.store.list('hits', { articleId: article.id })).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    const status = hits.at(-1)?.dedupeStatus ?? 'new';
    const l1 = current(await this.screeningsOf(article.id, substanceId), 'L1');
    if (!l1) return { needed: true, status };
    const lastUpdate = hits.filter((h) => h.dedupeStatus === 'updated_prior').at(-1)?.createdAt;
    return { needed: !!lastUpdate && lastUpdate > l1.decidedAt, status };
  }

  /** `GET /screening/queue?level&substanceId&olderThanDays`. */
  async queue(
    ctx: RequestContext,
    q: { level: M3ScreenLevel; substanceId?: UUID; olderThanDays?: number },
  ): Promise<QueueItem[]> {
    await this.p.authz.assert(ctx, 'm3.screening.decide');
    const now = this.p.clock.now().getTime();
    const items: QueueItem[] = [];
    for (const a of await this.store.list('articles')) {
      if (
        q.olderThanDays !== undefined &&
        now - Date.parse(a.firstRetrievedAt) < q.olderThanDays * 86_400_000
      )
        continue;
      for (const substanceId of await this.articles.substancesOf(a)) {
        if (q.substanceId && substanceId !== q.substanceId) continue;
        const screenings = await this.screeningsOf(a.id, substanceId);
        let include = false;
        let status: QueueItem['dedupeStatus'] = 'new';
        let rule = 'M3_LIT_L1_SCREEN';
        if (q.level === 'L1') {
          const n = await this.needsL1(a, substanceId);
          include = n.needed;
          status = n.status;
        } else {
          const l1 = current(screenings, 'L1');
          const outcomes = (
            await this.store.list('outcomes', { articleId: a.id, substanceId })
          ).filter((o) => !o.deletedAt);
          include =
            !!l1 &&
            (l1.l1Decision === 'potential_icsr' || l1.l1Decision === 'needs_full_text') &&
            (outcomes.length === 0 || outcomes.some((o) => o.confirmedAt === null));
          rule = 'M3_LIT_L2_REVIEW';
        }
        if (!include) continue;
        const dl = (await openDeadlines(this.p, articleRef(a.id), rule))[0];
        items.push({
          articleId: a.id,
          substanceId,
          level: q.level,
          title: a.title,
          firstRetrievedAt: a.firstRetrievedAt,
          dueAt: dl?.dueAt ?? null,
          dedupeStatus: status,
        });
      }
    }
    return items.sort((x, y) => x.firstRetrievedAt.localeCompare(y.firstRetrievedAt));
  }

  /** `POST /screening` : décision de tri (L1, ou L2 avec la grille des critères). */
  async decide(ctx: RequestContext, body: unknown): Promise<ScreeningRow> {
    const input = parseM3Input(m3ScreeningBodySchema, body);
    return write(this.p, ctx, 'm3.screening.decide', undefined, (tctx) =>
      this.record(tctx, ctx, input),
    );
  }

  /** Traitement par lot (même décision pour plusieurs paires, une transaction). */
  async decideBatch(ctx: RequestContext, bodies: unknown[]): Promise<ScreeningRow[]> {
    const inputs = bodies.map((b) => parseM3Input(m3ScreeningBodySchema, b));
    return write(this.p, ctx, 'm3.screening.decide', undefined, async (tctx) => {
      const out: ScreeningRow[] = [];
      for (const i of inputs) out.push(await this.record(tctx, ctx, i));
      return out;
    });
  }

  private async record(
    tctx: TxRequestContext,
    ctx: RequestContext,
    input: ReturnType<typeof m3ScreeningBodySchema.parse>,
  ): Promise<ScreeningRow> {
    const article = await this.articles.require(input.articleId as UUID);
    const substanceId = input.substanceId as UUID;
    if (!(await this.articles.substancesOf(article)).includes(substanceId)) {
      m3Fail('VALIDATION', 'article_not_for_substance', { articleId: article.id });
    }
    const previous = await this.screeningsOf(article.id, substanceId);
    if (input.level === 'L2') {
      const l1 = current(previous, 'L1');
      if (!l1 || (l1.l1Decision !== 'potential_icsr' && l1.l1Decision !== 'needs_full_text')) {
        m3Fail('INVALID_STATE', 'l2_requires_l1_candidate');
      }
      if (!input.criteriaChecklist?.length) m3Fail('VALIDATION', 'criteria_checklist_required');
    }
    const row: ScreeningRow = {
      id: newId(this.p.clock),
      articleId: article.id,
      substanceId,
      level: input.level,
      reviewerId: ctx.actor.id,
      decidedAt: nowIso(this.p),
      l1Decision: input.level === 'L1' ? (input.l1Decision ?? null) : null,
      notRelevantReason:
        input.l1Decision === 'not_relevant' ? (input.notRelevantReason ?? null) : null,
      rationale: input.rationale,
      criteriaChecklist: (input.criteriaChecklist as CriteriaEntry[] | undefined) ?? null,
      qcSampled: false,
      qcReviewerId: null,
      qcDecision: null,
      qcAgree: null,
      qcAt: null,
      supersededById: null,
    };
    await this.store.insert(tctx, 'screenings', row);
    const before = current(previous, input.level);
    if (before) await this.store.update(tctx, 'screenings', { ...before, supersededById: row.id });
    await audit(this.p, tctx, {
      action: 'create',
      entity: m3Ref('m3_screening', row.id),
      after: json(row),
      ...(before ? { metadata: { supersedes: before.id } } : {}),
    });
    await publish(this.p, tctx, literatureArticleScreened, {
      articleId: article.id,
      substanceId,
      level: row.level,
      decision: row.l1Decision ?? 'not_applicable',
    });
    if (row.level === 'L1') {
      const pending = [];
      for (const s of await this.articles.substancesOf(article)) {
        if (s !== substanceId && (await this.needsL1(article, s)).needed) pending.push(s);
      }
      if (pending.length === 0)
        await meetM3(this.p, tctx, articleRef(article.id), 'M3_LIT_L1_SCREEN', { ref: row.id });
      if (row.l1Decision === 'potential_icsr' || row.l1Decision === 'needs_full_text') {
        await scheduleM3(
          this.p,
          tctx,
          'M3_LIT_FULLTEXT_REQUEST',
          articleRef(article.id),
          todayHe(this.p),
          { ownerRole: 'pv_specialist' },
        );
      }
      if (row.l1Decision === 'potential_icsr') {
        await scheduleM3(
          this.p,
          tctx,
          'M3_LIT_L2_REVIEW',
          articleRef(article.id),
          todayHe(this.p),
          { ownerRole: 'pv_specialist' },
        );
      }
    }
    return row;
  }
}
