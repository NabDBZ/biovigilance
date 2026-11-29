/**
 * Endpoints du tableau de bord, des indicateurs et du paquet de preuves (lot M3-15) :
 * `GET /kpis`, `POST /evidence-packages` ; routes locales `GET /dashboard`,
 * `GET /evidence-packages/:id`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m3IdParamsSchema, m3JobAcceptedSchema, m3KpiResponseSchema } from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { EvidenceService } from '../evidence/evidence.service.js';
import type { DashboardService } from './dashboard.service.js';

/** Tableau de bord, indicateurs, preuves. */
@Controller('api/v1/m3')
export class DashboardController {
  constructor(
    @Inject(M3_TOKENS.dashboard) private readonly dashboard: DashboardService,
    @Inject(M3_TOKENS.evidence) private readonly evidence: EvidenceService,
  ) {}

  @Get('dashboard')
  @RequirePermission('m3.kpi.read')
  async overview(@Req() req: unknown) {
    return this.dashboard.overview(toServiceContext(req));
  }

  @Get('kpis')
  @RequirePermission('m3.kpi.read')
  async kpis(@Query() query: unknown, @Req() req: unknown) {
    return m3KpiResponseSchema.parse(await this.dashboard.kpis(toServiceContext(req), query));
  }

  @Post('evidence-packages')
  @HttpCode(202)
  @RequirePermission('m3.evidence_package.generate')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m3JobAcceptedSchema.parse(await this.evidence.create(toServiceContext(req), body));
  }

  @Get('evidence-packages/:id')
  @RequirePermission('m3.evidence_package.generate')
  async job(@Param() params: unknown, @Req() req: unknown) {
    return this.evidence.get(
      toServiceContext(req),
      parseM3Input(m3IdParamsSchema, params).id as UUID,
    );
  }
}
