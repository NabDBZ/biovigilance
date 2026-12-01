/**
 * Endpoint du tableau GUI-0063 (`GET /api/v1/m7/dashboards/gvp`, §7).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { GvpDashboardService } from './gvp-dashboard.service.js';

/** Tableau GVP. */
@Controller('api/v1/m7/dashboards')
export class GvpDashboardController {
  constructor(@Inject(M7_TOKENS.dashboards) private readonly svc: GvpDashboardService) {}

  @Get('gvp')
  @RequirePermission('m7.gvp_dashboard.read')
  gvp(@Query() q: unknown, @Req() req: unknown) {
    return this.svc.gvp(toServiceContext(req), q);
  }
}
