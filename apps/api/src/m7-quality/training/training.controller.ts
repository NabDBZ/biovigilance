/**
 * Endpoints de la formation (`/api/v1/m7/training`, §7).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { TrainingService } from './training.service.js';

/** Formation. */
@Controller('api/v1/m7/training')
export class TrainingController {
  constructor(@Inject(M7_TOKENS.training) private readonly svc: TrainingService) {}

  @Get('matrix')
  @RequirePermission('m7.training_matrix.manage')
  matrix(@Req() req: unknown) {
    return this.svc.getMatrix(toServiceContext(req));
  }

  @Put('matrix')
  @RequirePermission('m7.training_matrix.manage')
  putMatrix(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.putMatrix(toServiceContext(req), body);
  }

  @Get('me')
  @RequirePermission('m7.training.attest')
  mine(@Req() req: unknown) {
    return this.svc.mine(toServiceContext(req));
  }

  @Post('assignments/:id/complete')
  @HttpCode(200)
  @RequirePermission('m7.training.attest')
  complete(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.complete(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
