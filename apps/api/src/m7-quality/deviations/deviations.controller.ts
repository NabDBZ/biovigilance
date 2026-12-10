/**
 * Endpoints des déviations (`/api/v1/m7/deviations`, §7). Les transitions exigent des
 * permissions différentes (enquête, clôture) : la garde exige une session, le service contrôle.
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
import { m7DeviationActionParamsSchema, m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { DeviationsService } from './deviations.service.js';

/** Déviations. */
@Controller('api/v1/m7/deviations')
export class DeviationsController {
  constructor(@Inject(M7_TOKENS.deviations) private readonly svc: DeviationsService) {}

  @Get()
  @RequirePermission('m7.validation.read')
  list(@Query() q: { status?: string; source?: string }, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), q);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('m7.deviation.open')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.create(toServiceContext(req), body);
  }

  @Get(':id')
  @RequirePermission('m7.validation.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.get(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Patch(':id')
  @RequireAccess('session')
  patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.patch(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  /** Défi de signature `approved` d'une décision (DC-M0-ESIGN) ; déclaré avant `:id/:action`. */
  @Post(':id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m7.deviation.investigate')
  signChallenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.signChallenge(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  @Post(':id/:action')
  @HttpCode(200)
  @RequirePermission('m7.deviation.open')
  act(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, action } = m7DeviationActionParamsSchema.parse(params);
    return this.svc.act(toServiceContext(req), id, action, body);
  }
}
