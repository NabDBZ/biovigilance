/**
 * `POST /api/v1/m2/jobs/:job/run` : tâches de fond de M2 (compte de service du travailleur).
 *
 * @packageDocumentation
 */
import { Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m2JobRunResultSchema } from '@biovigil/contracts/m2';
import { RequireAccess, toServiceContext } from '@biovigil/identity/guard';
import { M2_TOKENS } from '../common/tokens.js';
import type { M2JobsService } from './jobs.service.js';

/** Tâches de fond. */
@Controller('api/v1/m2')
export class M2JobsController {
  constructor(@Inject(M2_TOKENS.jobs) private readonly jobs: M2JobsService) {}

  @Post('jobs/:job/run')
  @HttpCode(200)
  @RequireAccess('service_account')
  async run(@Param() params: unknown, @Req() req: unknown) {
    return m2JobRunResultSchema.parse(await this.jobs.run(toServiceContext(req), params));
  }
}
