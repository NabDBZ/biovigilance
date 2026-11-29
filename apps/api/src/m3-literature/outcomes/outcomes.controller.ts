/**
 * Endpoints du tri de niveau 2 et des issues (lot M3-09) : `POST /articles/:id/outcomes`,
 * `POST /outcomes/:id/confirm` ; routes locales (demande `2026-11-29-m3-montage-api` §3, §4) :
 * `POST /outcomes/:id/sign-challenge`, `POST /articles/:id/attribution`, `GET /outcomes`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m3HandoffResultSchema,
  m3IdParamsSchema,
  m3OutcomeSchema,
  m3OutcomeTypeSchema,
  type M3AttributionInput,
} from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { outcomeViewRow } from '../articles/articles.controller.js';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { OutcomeRow } from '../store/model.js';
import type { OutcomeService } from './outcome.service.js';
import type { HandoffService } from '../handoff/handoff.service.js';

/** Vue `ArticleOutcome`. */
export const outcomeView = (o: OutcomeRow) => m3OutcomeSchema.parse(outcomeViewRow(o));

const attributionSchema = z
  .object({
    sameActiveIngredient: z.boolean().optional(),
    authorSuspectsProduct: z.boolean().optional(),
    citedBrand: z.enum(['biomed', 'other_mah', 'licensor_identical', 'none']).optional(),
    eventCountryMarketedByBiomed: z.boolean().optional(),
    dosageFormMarketedByBiomed: z.boolean().optional(),
    exposureBeforeFirstSale: z.boolean().optional(),
  })
  .strict();

const listQuery = z
  .object({ substanceId: z.string().uuid().optional(), type: m3OutcomeTypeSchema.optional() })
  .strict();

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Issues. */
@Controller('api/v1/m3')
export class OutcomesController {
  constructor(
    @Inject(M3_TOKENS.outcomes) private readonly outcomes: OutcomeService,
    @Inject(M3_TOKENS.handoff) private readonly handoffs: HandoffService,
  ) {}

  @Post('articles/:id/outcomes')
  @RequirePermission('m3.outcome.propose')
  async propose(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return (await this.outcomes.propose(toServiceContext(req), id(params), body)).map(outcomeView);
  }

  @Post('articles/:id/attribution')
  @HttpCode(200)
  @RequirePermission('m3.outcome.propose')
  async attribution(@Body() body: unknown, @Req() req: unknown) {
    return this.outcomes.assist(
      toServiceContext(req),
      parseM3Input(attributionSchema, body) as M3AttributionInput,
    );
  }

  @Get('outcomes')
  @RequirePermission('m3.article.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM3Input(listQuery, query);
    const items = await this.outcomes.list(toServiceContext(req), {
      ...(q.substanceId ? { substanceId: q.substanceId as UUID } : {}),
      ...(q.type ? { type: q.type } : {}),
    });
    return { items: items.map(outcomeView), total: items.length };
  }

  @Post('outcomes/:id/sign-challenge')
  @HttpCode(200)
  @RequirePermission('m3.outcome.confirm')
  async challenge(@Param() params: unknown, @Req() req: unknown) {
    return this.outcomes.signChallenge(toServiceContext(req), id(params));
  }

  @Post('outcomes/:id/handoff')
  @HttpCode(200)
  @RequirePermission('m3.handoff.retry')
  async handoff(@Param() params: unknown, @Req() req: unknown) {
    return m3HandoffResultSchema.parse(
      await this.handoffs.handoffRoute(toServiceContext(req), id(params)),
    );
  }

  @Post('outcomes/:id/confirm')
  @HttpCode(200)
  @RequirePermission('m3.outcome.confirm')
  async confirm(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return outcomeView(await this.outcomes.confirm(toServiceContext(req), id(params), body));
  }
}
