/**
 * `GET /api/v1/m1/dashboards/compliance` (lot M1-31).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M1_DASHBOARD_TOKENS } from './dashboard.providers.js';
import type { ComplianceDashboardService } from './dashboard.service.js';

/** Tableau de bord de conformité. */
@Controller('api/v1/m1/dashboards')
export class DashboardController {
  constructor(
    @Inject(M1_DASHBOARD_TOKENS.service) private readonly dashboard: ComplianceDashboardService,
  ) {}

  @Get('readiness')
  @RequirePermission('m1.dashboard.read')
  async readiness(@Req() req: unknown) {
    return this.dashboard.readiness(toServiceContext(req));
  }

  @Get('compliance')
  @RequirePermission('m1.dashboard.read')
  async compliance(@Query() query: unknown, @Req() req: unknown) {
    return this.dashboard.compliance(toServiceContext(req), query);
  }
}
