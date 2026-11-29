/**
 * Endpoints des jeux d'exposition (`/api/v1/m2/exposure-datasets`, lot M2-05).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m2ExposureDatasetSchema, m2IdParamsSchema } from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import { EXPOSURE_CSV_TEMPLATE } from './template.js';
import type { ExposureService } from './exposure.service.js';

interface Reply {
  header(name: string, value: string): unknown;
}

/** Jeux d'exposition. */
@Controller('api/v1/m2')
export class ExposureController {
  constructor(@Inject(M2_TOKENS.exposure) private readonly svc: ExposureService) {}

  @Post('exposure-datasets')
  @RequirePermission('m2.exposure.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2ExposureDatasetSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Post('exposure-datasets/:id/validate')
  @RequirePermission('m2.exposure.validate')
  async validate(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ExposureDatasetSchema.parse(
      await this.svc.validate(toServiceContext(req), id as UUID),
    );
  }

  /** Gabarit CSV `exposure_import_v1` (données fictives d'exemple). */
  @Get('exposure-datasets/template.csv')
  @RequirePermission('m2.exposure.read')
  template(@Res({ passthrough: true }) reply: Reply) {
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', 'attachment; filename="exposure_import_v1.csv"');
    return EXPOSURE_CSV_TEMPLATE;
  }

  @Get('exposure-datasets/:id')
  @RequirePermission('m2.exposure.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ExposureDatasetSchema.parse(await this.svc.get(toServiceContext(req), id as UUID));
  }
}
