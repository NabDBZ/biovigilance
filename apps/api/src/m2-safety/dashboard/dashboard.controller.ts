/**
 * Endpoints de restitution de M2 (`/api/v1/m2/dashboard`, `/kpis`, `/inspection-packages`,
 * lot M2-21).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2DashboardSchema,
  m2IdParamsSchema,
  m2InspectionPackageSchema,
  m2JobAcceptedSchema,
  m2KpiResponseSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { InspectionPackageService } from '../inspection/inspection.service.js';
import type { DashboardService } from './dashboard.service.js';

/** Tableau de bord, indicateurs et paquet d'inspection. */
@Controller('api/v1/m2')
export class DashboardController {
  constructor(
    @Inject(M2_TOKENS.dashboard) private readonly dashboard: DashboardService,
    @Inject(M2_TOKENS.inspection) private readonly inspection: InspectionPackageService,
  ) {}

  @Get('dashboard')
  @RequirePermission('m2.dashboard.read')
  async get(@Req() req: unknown) {
    return m2DashboardSchema.parse(await this.dashboard.dashboard(toServiceContext(req)));
  }

  @Get('kpis')
  @RequirePermission('m2.dashboard.read')
  async kpis(@Query() query: unknown, @Req() req: unknown) {
    return m2KpiResponseSchema.parse(await this.dashboard.kpis(toServiceContext(req), query));
  }

  @Post('inspection-packages')
  @HttpCode(202)
  @RequirePermission('m2.inspection_package.generate')
  async generate(@Body() body: unknown, @Req() req: unknown) {
    return m2JobAcceptedSchema.parse(await this.inspection.generate(toServiceContext(req), body));
  }

  @Get('inspection-packages/:id')
  @RequirePermission('m2.inspection_package.generate')
  async package(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2InspectionPackageSchema.parse(
      await this.inspection.get(toServiceContext(req), id as UUID),
    );
  }
}
