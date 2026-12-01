/**
 * Endpoints des articles et du tri (lot M3-08) : `GET /articles`, `GET /articles/:id`,
 * `POST /articles/manual`, `GET /screening/queue`, `POST /screening`. Le contact de l'auteur
 * correspondant (PII) est toujours masqué en sortie.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { pageSchema } from '@biovigil/contracts';
import {
  m3ArticleDetailSchema,
  m3ArticleSchema,
  m3IdParamsSchema,
  m3ScreeningQueueItemSchema,
  m3ScreeningQueueQuerySchema,
  m3ScreeningSchema,
} from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { ScreeningService } from '../screening/l1/screening.service.js';
import type { ArticleRow, CopyRow, OutcomeRow, ScreeningRow } from '../store/model.js';
import type { ArticleService } from './article.service.js';

/** Vue `Article` (contact de l'auteur masqué). */
export function articleView(a: ArticleRow) {
  return m3ArticleSchema.parse({
    id: a.id,
    pmid: a.pmid,
    doi: a.doi,
    embasePui: a.embasePui,
    title: a.title,
    abstract: a.abstract,
    authors: a.authors,
    correspondingAuthorContact: a.correspondingAuthorContact
      ? { masked: true, kind: 'contact' }
      : null,
    journal: a.journal,
    pubYear: a.pubYear,
    pubDate: a.pubDate,
    language: a.language,
    publicationTypes: a.publicationTypes,
    isConferenceAbstract: a.isConferenceAbstract,
    retracted: a.retracted,
    firstRetrievedAt: a.firstRetrievedAt,
    receivedByContractorAt: a.receivedByContractorAt,
    contractorPartnerId: a.contractorPartnerId,
    metadataVersion: a.metadataVersion,
  });
}

/** Vue `Screening`. */
export function screeningView(s: ScreeningRow) {
  return m3ScreeningSchema.parse(s);
}

/** Vue `ArticleOutcome`. */
export function outcomeViewRow(o: OutcomeRow) {
  const {
    createdAt: _c,
    updatedAt: _u,
    deletedAt: _d,
    deletedReason: _r,
    m1IntakeId: _i,
    handoffAttempts: _a,
    handoffError: _e,
    handedOffAt: _h,
    ...view
  } = o;
  void [_i, _a, _e, _h];
  void _c;
  void _u;
  void _d;
  void _r;
  return view;
}

/** Fiche article. */
export function articleDetailView(d: {
  article: ArticleRow;
  screenings: ScreeningRow[];
  outcomes: OutcomeRow[];
  copies: CopyRow[];
}) {
  return m3ArticleDetailSchema.parse({
    ...articleView(d.article),
    screenings: d.screenings.map(screeningView),
    outcomes: d.outcomes.map(outcomeViewRow),
    copyIds: d.copies.map((c) => c.id),
  });
}

/** Articles et tri. */
@Controller('api/v1/m3')
export class ArticlesController {
  constructor(
    @Inject(M3_TOKENS.articles) private readonly articles: ArticleService,
    @Inject(M3_TOKENS.screening) private readonly screening: ScreeningService,
  ) {}

  @Get('articles')
  @RequirePermission('m3.article.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const items = await this.articles.list(toServiceContext(req), query);
    return pageSchema(m3ArticleSchema).parse({
      items: items.map(articleView),
      total: items.length,
    });
  }

  @Get('articles/:id')
  @RequirePermission('m3.article.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseM3Input(m3IdParamsSchema, params);
    return articleDetailView(await this.articles.detail(toServiceContext(req), id as UUID));
  }

  @Post('articles/manual')
  @RequirePermission('m3.article.create')
  async manual(@Body() body: unknown, @Req() req: unknown) {
    return articleView(await this.articles.createManual(toServiceContext(req), body));
  }

  @Get('screening/queue')
  @RequirePermission('m3.screening.decide')
  async queue(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM3Input(m3ScreeningQueueQuerySchema, query);
    const items = await this.screening.queue(toServiceContext(req), {
      level: q.level,
      ...(q.substanceId ? { substanceId: q.substanceId as UUID } : {}),
      ...(q.olderThanDays !== undefined ? { olderThanDays: q.olderThanDays } : {}),
    });
    return pageSchema(m3ScreeningQueueItemSchema).parse({ items, total: items.length });
  }

  @Post('screening')
  @RequirePermission('m3.screening.decide')
  async decide(@Body() body: unknown, @Req() req: unknown) {
    return screeningView(await this.screening.decide(toServiceContext(req), body));
  }
}
