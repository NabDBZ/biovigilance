/**
 * Endpoints des exports (lot M1-30) : `GET /cases/{id}/exports/cioms`, `GET /exports/line-listing`.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Param, Query, Req } from '@nestjs/common';
import { caseIdParamsSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M1_EXPORT_TOKENS } from './export.providers.js';
import type { ExportService } from './export.service.js';

/** Exports audités. */
@Controller('api/v1/m1')
export class ExportController {
  constructor(@Inject(M1_EXPORT_TOKENS.service) private readonly exports: ExportService) {}

  @Get('cases/:id/exports/cioms')
  @RequirePermission('m1.export.generate')
  async cioms(@Param() params: unknown, @Query() query: unknown, @Req() req: unknown) {
    return this.exports.cioms(toServiceContext(req), caseIdParamsSchema.parse(params).id, query);
  }

  @Get('exports/line-listing')
  @RequirePermission('m1.export.generate')
  async lineListing(@Query() query: unknown, @Req() req: unknown) {
    return this.exports.lineListing(toServiceContext(req), query);
  }
}
