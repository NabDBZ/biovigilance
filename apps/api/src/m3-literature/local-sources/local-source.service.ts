/**
 * Sources et revues des sources locales (lot M3-12 ; spec §3.1 étape 5, §11) :
 * - paramétrage des sources (`GET /sources`, `PUT /sources/:id`) ;
 * - revue par numéro d'une revue non indexée ou d'un congrès (`POST /local-sources/:id/reviews`) :
 *   « rien trouvé » (0) ou articles saisis (dédoublonnés), `SearchRecord` (DC-M3-03) dans la
 *   transaction, preuve facultative ; échéance `M3_LIT_LOCAL_SOURCE_REVIEW` satisfaite puis
 *   replanifiée (`reviewEveryDays`, 30 j par défaut ; décalage du jour 0 comme le cycle de
 *   recherche, demande §2) ; planification initiale par la passe quotidienne.
 *
 * Liste des revues et congrès **à confirmer par Biomed** (QO 5). REQ-M3-002, REQ-M3-008.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M3_LOCAL_SOURCE_REVIEW_DAYS,
  addDays,
  m3LocalSourceReviewBodySchema,
  m3SourceBodySchema,
} from '@biovigil/contracts/m3';
import { meetM3, openDeadlines, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  todayHe,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { ArticleService } from '../articles/article.service.js';
import type { LocalReviewRow, SourceRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

const sourceRef = (id: UUID) => m3Ref('m3_lit_source', id);

/** Source locale et son état de revue. */
export interface LocalSourceState {
  source: SourceRow;
  lastReview: LocalReviewRow | null;
  dueAt: string | null;
}

/** Service des sources et revues locales. */
export class LocalSourceService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly articles: ArticleService,
  ) {}

  async sources(ctx: RequestContext): Promise<SourceRow[]> {
    await this.p.authz.assert(ctx, 'm3.source.read');
    return (await this.store.list('sources')).sort(
      (a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name),
    );
  }

  async source(ctx: RequestContext, id: UUID): Promise<SourceRow> {
    await this.p.authz.assert(ctx, 'm3.source.read');
    const s = await this.store.get('sources', id);
    if (!s) m3Fail('NOT_FOUND', 'source_not_found', { id });
    return s;
  }

  /** `PUT /sources/:id`. */
  async configure(ctx: RequestContext, id: UUID, body: unknown): Promise<SourceRow> {
    const input = parseM3Input(m3SourceBodySchema, body);
    return write(this.p, ctx, 'm3.source.manage', undefined, async (tctx) => {
      const before = await this.store.get('sources', id);
      if (!before) m3Fail('NOT_FOUND', 'source_not_found', { id });
      if (before.code === 'embase' && input.accessMode === 'api')
        m3Fail('VALIDATION', 'embase_api_disabled');
      const after: SourceRow = {
        ...before,
        accessMode: input.accessMode,
        importFormats: input.importFormats,
        reviewEveryDays: input.reviewEveryDays ?? before.reviewEveryDays,
        licenceId: (input.licenceId as UUID | undefined) ?? null,
        active: input.active,
        updatedAt: nowIso(this.p),
      };
      await this.store.update(tctx, 'sources', after);
      await audit(this.p, tctx, {
        action: 'config_change',
        entity: sourceRef(id),
        before: json(before),
        after: json(after),
        reason: 'paramétrage de la source',
      });
      return after;
    });
  }

  /** Sources locales avec dernière revue et échéance. */
  async localSources(ctx: RequestContext): Promise<LocalSourceState[]> {
    await this.p.authz.assert(ctx, 'm3.source.read');
    const out: LocalSourceState[] = [];
    for (const source of await this.store.list('sources', { accessMode: 'manual_review' })) {
      const reviews = (await this.store.list('localReviews', { sourceId: source.id })).sort(
        (a, b) => b.reviewedAt.localeCompare(a.reviewedAt),
      );
      const dl = (
        await openDeadlines(this.p, sourceRef(source.id), 'M3_LIT_LOCAL_SOURCE_REVIEW')
      )[0];
      out.push({ source, lastReview: reviews[0] ?? null, dueAt: dl?.dueAt ?? null });
    }
    return out.sort((a, b) => a.source.name.localeCompare(b.source.name));
  }

  private async schedule(tctx: Parameters<typeof scheduleM3>[1], source: SourceRow) {
    const every = source.reviewEveryDays ?? M3_LOCAL_SOURCE_REVIEW_DAYS;
    const shift = every - M3_LOCAL_SOURCE_REVIEW_DAYS;
    return scheduleM3(
      this.p,
      tctx,
      'M3_LIT_LOCAL_SOURCE_REVIEW',
      sourceRef(source.id),
      addDays(todayHe(this.p), shift),
      {
        ownerRole: 'pv_specialist',
        ...(shift !== 0 ? { note: `revue tous les ${every} j (jour 0 décalé de ${shift} j)` } : {}),
      },
    );
  }

  /** Passe quotidienne : planifie la revue des sources locales actives sans échéance ouverte. */
  async planReviews(ctx: RequestContext): Promise<number> {
    let n = 0;
    for (const source of await this.store.list('sources', {
      accessMode: 'manual_review',
      active: true,
    })) {
      if (
        (await openDeadlines(this.p, sourceRef(source.id), 'M3_LIT_LOCAL_SOURCE_REVIEW')).length > 0
      )
        continue;
      await this.p.transactions.run(ctx, (tctx) => this.schedule(tctx, source));
      n += 1;
    }
    return n;
  }

  /** `POST /local-sources/:id/reviews`. */
  async review(ctx: RequestContext, sourceId: UUID, body: unknown): Promise<LocalReviewRow> {
    const input = parseM3Input(m3LocalSourceReviewBodySchema, body);
    if (input.articles.length !== input.articlesFound) {
      m3Fail('VALIDATION', 'local_review_count_mismatch', {
        declared: input.articlesFound,
        entered: input.articles.length,
      });
    }
    const source = await this.store.get('sources', sourceId);
    if (!source || source.accessMode !== 'manual_review')
      m3Fail('VALIDATION', 'not_a_local_source', { sourceId });
    const created: UUID[] = [];
    for (const a of input.articles) {
      const art = await this.articles.createManual(ctx, {
        source: source.code,
        citation: a.citation,
        ...(a.doi ? { doi: a.doi } : {}),
      });
      created.push(art.id);
    }
    return write(this.p, ctx, 'm3.local_source.review', undefined, async (tctx) => {
      const now = nowIso(this.p);
      const record = await this.p.searchRecords.create(tctx, {
        source: 'literature',
        sourceModule: 'm3',
        query: `${source.name} — ${input.issueLabel}`,
        runAt: now,
        resultsCount: input.articlesFound,
        reviewerId: ctx.actor.id,
      });
      const row: LocalReviewRow = {
        id: newId(this.p.clock),
        sourceId,
        issueLabel: input.issueLabel,
        reviewedAt: now,
        reviewerId: ctx.actor.id,
        articlesFound: input.articlesFound,
        searchRecordId: record.id,
        evidenceAttachmentId: (input.evidenceFileId as UUID | undefined) ?? null,
      };
      await this.store.insert(tctx, 'localReviews', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m3Ref('m3_local_source_review', row.id),
        after: json(row),
        metadata: { articleIds: created },
      });
      await meetM3(this.p, tctx, sourceRef(sourceId), 'M3_LIT_LOCAL_SOURCE_REVIEW', {
        ref: row.id,
      });
      await this.schedule(tctx, source);
      return row;
    });
  }
}
