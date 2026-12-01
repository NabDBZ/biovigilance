/**
 * Endpoints du contrôle qualité (lot M3-13) : `GET /qc/samples?month`, `POST /qc/samples`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import { m3QcSampleSchema, m3ScreeningSchema } from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M3_TOKENS } from '../common/tokens.js';
import type { QcService } from './qc.service.js';

/** Contrôle qualité. */
@Controller('api/v1/m3')
export class QcController {
  constructor(@Inject(M3_TOKENS.qc) private readonly qc: QcService) {}

  @Get('qc/samples')
  @RequirePermission('m3.qc.review')
  async sample(@Query() query: unknown, @Req() req: unknown) {
    return m3QcSampleSchema.parse(await this.qc.sample(toServiceContext(req), query));
  }

  @Post('qc/samples')
  @HttpCode(200)
  @RequirePermission('m3.qc.review')
  async decide(@Body() body: unknown, @Req() req: unknown) {
    return m3ScreeningSchema.parse(await this.qc.decide(toServiceContext(req), body));
  }
}
