/**
 * Endpoints de la bibliothèque de PNF (`/api/v1/m7/sops`, §7).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { SopsService } from './sops.service.js';

/** PNF. */
@Controller('api/v1/m7/sops')
export class SopsController {
  constructor(@Inject(M7_TOKENS.sops) private readonly svc: SopsService) {}

  @Get()
  @RequirePermission('m7.validation.read')
  list(@Query() q: { family?: string; status?: string }, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), q);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('m7.sop.manage')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.create(toServiceContext(req), body);
  }

  @Post('catalogue')
  @HttpCode(200)
  @RequirePermission('m7.sop.manage')
  loadCatalogue(@Req() req: unknown) {
    return this.svc.loadCatalogue(toServiceContext(req));
  }

  @Get(':id')
  @RequirePermission('m7.validation.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.get(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Patch(':id')
  @RequirePermission('m7.sop.manage')
  patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.patch(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  @Post(':id/effective')
  @HttpCode(200)
  @RequirePermission('m7.sop.manage')
  effective(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.makeEffective(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
