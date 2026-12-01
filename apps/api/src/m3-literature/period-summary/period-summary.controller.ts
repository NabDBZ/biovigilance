/**
 * Endpoints de la synthèse de période (lot M3-14) : `GET /period-summary` (compte de service M2,
 * sans PII, `asOf`) ; routes locales `GET /period-summaries` et
 * `POST /period-summaries/:id/regenerate` (écrans M3-15).
 *
 * @packageDocumentation
 */
import { Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m3IdParamsSchema, m3PeriodSummarySchema } from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { PeriodSummaryService } from './period-summary.service.js';

const listQuery = z.object({ substanceId: z.string().uuid().optional() }).strict();

/** Synthèse de période. */
@Controller('api/v1/m3')
export class PeriodSummaryController {
  constructor(@Inject(M3_TOKENS.periodSummary) private readonly summaries: PeriodSummaryService) {}

  @Get('period-summary')
  @RequirePermission('m3.period_summary.read')
  async get(@Query() query: unknown, @Req() req: unknown) {
    return m3PeriodSummarySchema.parse(await this.summaries.get(toServiceContext(req), query));
  }

  @Get('period-summaries')
  @RequirePermission('m3.period_summary.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM3Input(listQuery, query);
    const items = await this.summaries.list(
      toServiceContext(req),
      q.substanceId as UUID | undefined,
    );
    return { items, total: items.length };
  }

  @Post('period-summaries/:id/regenerate')
  @HttpCode(200)
  @RequirePermission('m3.run.execute')
  async regenerate(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseM3Input(m3IdParamsSchema, params);
    return this.summaries.regenerate(toServiceContext(req), id as UUID);
  }
}
