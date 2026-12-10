/**
 * Endpoints des CAPA (`/api/v1/m7/capas`, §7). La clôture exige `m7.quality.close` (contrôlée
 * par le service) ; les autres transitions, `m7.capa.manage`.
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
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { CapaService } from './capa.service.js';

/** CAPA. */
@Controller('api/v1/m7/capas')
export class CapaController {
  constructor(@Inject(M7_TOKENS.capas) private readonly svc: CapaService) {}

  @Get()
  @RequirePermission('m7.validation.read')
  list(@Query() q: { status?: string; sourceId?: string }, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), q);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('m7.capa.manage')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.create(toServiceContext(req), body);
  }

  @Get(':id')
  @RequirePermission('m7.validation.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.get(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  /** Défi de signature `approved` : approbation du plan ou clôture (DC-M0-ESIGN). */
  @Post(':id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m7.capa.manage')
  signChallenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.signChallenge(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  @Patch(':id')
  @RequireAccess('session')
  patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.patch(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
