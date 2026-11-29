/**
 * `GET /api/v1/m4/dashboard` (E1) et `GET /api/v1/m4/work-items` (E2, route ajoutée) — lot M4-20.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Req } from '@nestjs/common';
import { m4DashboardSchema, m4WorkItemListSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

/** Tableau de bord et file de travail. */
@Controller('api/v1/m4')
export class DashboardController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Get('dashboard')
  @RequirePermission('m4.dashboard.read')
  async dashboard(@Req() req: unknown) {
    return m4DashboardSchema.parse(await this.s.dashboard.dashboard(toServiceContext(req)));
  }

  @Get('work-items')
  @RequirePermission('m4.dashboard.read')
  async workItems(@Req() req: unknown) {
    return m4WorkItemListSchema.parse({
      items: await this.s.dashboard.workItems(toServiceContext(req)),
    });
  }
}
