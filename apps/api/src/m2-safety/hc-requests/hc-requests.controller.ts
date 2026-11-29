/**
 * Endpoints des demandes de Santé Canada (`/api/v1/m2/hc-requests`) et création d'un RSSP
 * (`POST /api/v1/m2/reports`), lot M2-09.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m2HcRequestSchema, m2IdParamsSchema, m2ReportSchema } from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { HcRequestService } from './hc-request.service.js';

/** Demandes de Santé Canada. */
@Controller('api/v1/m2')
export class HcRequestsController {
  constructor(@Inject(M2_TOKENS.hcRequests) private readonly svc: HcRequestService) {}

  @Get('hc-requests')
  @RequirePermission('m2.hc_request.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Post('hc-requests')
  @RequirePermission('m2.hc_request.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2HcRequestSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Patch('hc-requests/:id')
  @RequirePermission('m2.hc_request.manage')
  async patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2HcRequestSchema.parse(await this.svc.patch(toServiceContext(req), id as UUID, body));
  }

  @Post('hc-requests/:id/link-report')
  @RequirePermission('m2.hc_request.manage')
  async link(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2HcRequestSchema.parse(
      await this.svc.linkReport(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('reports')
  @RequirePermission('m2.report.edit')
  async createIrsr(@Body() body: unknown, @Req() req: unknown) {
    return m2ReportSchema.parse(await this.svc.createIrsr(toServiceContext(req), body));
  }
}
