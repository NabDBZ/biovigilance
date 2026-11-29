/**
 * Endpoints des exécutions et de la couverture (lot M3-05) : `GET/POST /runs`,
 * `POST /runs/:id/retry`, `GET /coverage` ; `GET /runs/:id` (lecture, écrans M3-15).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { pageSchema } from '@biovigil/contracts';
import {
  m3CoverageSchema,
  m3IdParamsSchema,
  m3RunListQuerySchema,
  m3RunSchema,
} from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { CoverageService } from '../coverage/coverage.service.js';
import type { RunRow } from '../store/model.js';
import type { RunService } from './run.service.js';

/** Vue `LitRun`. */
export function runView(r: RunRow) {
  return m3RunSchema.parse({
    id: r.id,
    strategyId: r.strategyId,
    queryId: r.queryId,
    sourceId: r.sourceId,
    windowFrom: r.windowFrom,
    windowTo: r.windowTo,
    dateField: r.dateField,
    scheduledFor: r.scheduledFor,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
    executedById: r.executedById,
    status: r.status,
    reportedCount: r.reportedCount,
    retrievedCount: r.retrievedCount,
    newCount: r.newCount,
    duplicateCount: r.duplicateCount,
    splitParentRunId: r.splitParentRunId,
    attempts: r.attempts,
    error: r.error,
    rawAttachmentId: r.rawAttachmentId,
    evidenceAttachmentId: r.evidenceAttachmentId,
    searchRecordId: r.searchRecordId,
    countMismatchJustification: r.countMismatchJustification,
    deadlineId: r.deadlineId,
  });
}

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Exécutions et couverture. */
@Controller('api/v1/m3')
export class RunsController {
  constructor(
    @Inject(M3_TOKENS.runs) private readonly runs: RunService,
    @Inject(M3_TOKENS.coverage) private readonly coverage: CoverageService,
  ) {}

  @Get('runs')
  @RequirePermission('m3.run.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM3Input(m3RunListQuerySchema, query);
    const items = await this.runs.list(toServiceContext(req), {
      ...(q.strategyId ? { strategyId: q.strategyId as UUID } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from ? { from: q.from } : {}),
      ...(q.to ? { to: q.to } : {}),
    });
    return pageSchema(m3RunSchema).parse({ items: items.map(runView), total: items.length });
  }

  @Get('runs/:id')
  @RequirePermission('m3.run.read')
  async get(@Param() params: unknown) {
    return runView(await this.runs.get(id(params)));
  }

  @Post('runs')
  @RequirePermission('m3.run.execute')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return runView(await this.runs.create(toServiceContext(req), body));
  }

  @Post('runs/:id/retry')
  @HttpCode(200)
  @RequirePermission('m3.run.execute')
  async retry(@Param() params: unknown, @Req() req: unknown) {
    return runView(await this.runs.retry(toServiceContext(req), id(params)));
  }

  @Get('coverage')
  @RequirePermission('m3.run.read')
  async getCoverage(@Query() query: unknown, @Req() req: unknown) {
    const c = await this.coverage.get(toServiceContext(req), query);
    return m3CoverageSchema.parse({ intervals: c.intervals, gaps: c.gaps });
  }
}
