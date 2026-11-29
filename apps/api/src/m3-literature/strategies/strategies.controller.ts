/**
 * Endpoints des stratégies (`/api/v1/m3/strategies…`, lot M3-03). La garde contrôle la
 * permission déclarée ; le service contrôle l'état, l'auteur et la séparation des tâches.
 * `POST /strategies/:id/sign-challenge` crée le défi de signature côté serveur (convention
 * `EsignProof`, instantané calculé par M3).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { pageSchema } from '@biovigil/contracts';
import {
  m3DiffParamsSchema,
  m3IdParamsSchema,
  m3QuerySchema,
  m3StrategyDiffSchema,
  m3StrategyListQuerySchema,
  m3StrategySchema,
} from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { StrategyBundle, StrategyService } from './strategy.service.js';

/** Vue `LitStrategy`. */
export function strategyView(b: StrategyBundle) {
  const s = b.strategy;
  return m3StrategySchema.parse({
    id: s.id,
    substanceId: s.substanceId,
    version: s.version,
    status: s.status,
    frequencyDays: s.frequencyDays,
    riskJustification: s.riskJustification,
    relevanceCriteria: s.relevanceCriteria,
    includeClass: s.includeClass,
    effectiveFrom: s.effectiveFrom,
    effectiveTo: s.effectiveTo,
    documentId: s.documentId,
    approvedVersionId: s.approvedVersionId,
    authorId: s.authorId,
    approverId: s.approverId,
    terms: b.terms.map((t) => ({
      id: t.id,
      category: t.category,
      value: t.value,
      ...(t.language ? { language: t.language } : {}),
    })),
    queries: b.queries.map(queryView),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  });
}

/** Vue d'une requête. */
export function queryView(q: StrategyBundle['queries'][number]) {
  return m3QuerySchema.parse({
    id: q.id,
    strategyId: q.strategyId,
    sourceId: q.sourceId,
    queryText: q.queryText,
    queryHash: q.queryHash,
    ...(q.limits ? { limits: q.limits } : {}),
  });
}

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Stratégies de recherche. */
@Controller('api/v1/m3')
export class StrategiesController {
  constructor(@Inject(M3_TOKENS.strategies) private readonly strategies: StrategyService) {}

  @Get('strategies')
  @RequirePermission('m3.strategy.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM3Input(m3StrategyListQuerySchema, query);
    const items = await this.strategies.list(toServiceContext(req), {
      ...(q.substanceId ? { substanceId: q.substanceId as UUID } : {}),
      ...(q.status ? { status: q.status } : {}),
    });
    return pageSchema(m3StrategySchema).parse({
      items: items.map(strategyView),
      total: items.length,
    });
  }

  @Post('strategies')
  @RequirePermission('m3.strategy.edit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return strategyView(await this.strategies.create(toServiceContext(req), body));
  }

  @Patch('strategies/:id')
  @RequirePermission('m3.strategy.edit')
  async patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return strategyView(await this.strategies.patch(toServiceContext(req), id(params), body));
  }

  @Put('strategies/:id/terms')
  @RequirePermission('m3.strategy.edit')
  async terms(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const terms = await this.strategies.putTerms(toServiceContext(req), id(params), body);
    return terms.map((t) => ({
      id: t.id,
      category: t.category,
      value: t.value,
      ...(t.language ? { language: t.language } : {}),
    }));
  }

  @Put('strategies/:id/queries')
  @RequirePermission('m3.strategy.edit')
  async queries(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return (await this.strategies.putQueries(toServiceContext(req), id(params), body)).map(
      queryView,
    );
  }

  @Post('strategies/:id/preview-count')
  @HttpCode(200)
  @RequirePermission('m3.strategy.edit')
  async preview(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.strategies.previewCount(toServiceContext(req), id(params), body);
  }

  @Get('strategies/:id/diff/:otherId')
  @RequirePermission('m3.strategy.read')
  async diff(@Param() params: unknown, @Req() req: unknown) {
    const p = parseM3Input(m3DiffParamsSchema, params);
    return m3StrategyDiffSchema.parse(
      await this.strategies.diff(toServiceContext(req), p.id as UUID, p.otherId as UUID),
    );
  }

  @Post('strategies/:id/submit')
  @HttpCode(200)
  @RequirePermission('m3.strategy.edit')
  async submit(@Param() params: unknown, @Req() req: unknown) {
    return strategyView(await this.strategies.submit(toServiceContext(req), id(params)));
  }

  @Post('strategies/:id/sign-challenge')
  @HttpCode(200)
  @RequirePermission('m3.strategy.approve')
  async challenge(@Param() params: unknown, @Req() req: unknown) {
    return this.strategies.signChallenge(toServiceContext(req), id(params));
  }

  @Post('strategies/:id/approve')
  @HttpCode(200)
  @RequirePermission('m3.strategy.approve')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return strategyView(await this.strategies.approve(toServiceContext(req), id(params), body));
  }

  @Post('strategies/:id/review-no-change')
  @HttpCode(200)
  @RequirePermission('m3.strategy.approve')
  async reviewNoChange(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return strategyView(
      await this.strategies.reviewNoChange(toServiceContext(req), id(params), body),
    );
  }
}
