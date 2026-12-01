/**
 * `POST /api/v1/m2/reports/:id/lock` : gel manuel des données à la DLP (pv_head ; le travailleur
 * gèle automatiquement).
 *
 * @packageDocumentation
 */
import { Controller, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m2IdParamsSchema } from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../../common/platform.js';
import { M2_TOKENS } from '../../common/tokens.js';
import { reportView } from '../views.js';
import type { AsrScheduler } from './asr-scheduler.js';

/** Gel des rapports. */
@Controller('api/v1/m2')
export class ReportLockController {
  constructor(@Inject(M2_TOKENS.scheduler) private readonly scheduler: AsrScheduler) {}

  @Post('reports/:id/lock')
  @RequirePermission('m2.report.lock')
  async lock(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return reportView(await this.scheduler.lock(toServiceContext(req), id as UUID));
  }
}
