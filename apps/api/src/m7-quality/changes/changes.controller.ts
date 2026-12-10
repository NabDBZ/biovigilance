/**
 * Endpoints des changements (`/api/v1/m7/changes`, §7). Les actions de `POST
 * /changes/:id/:action` exigent des permissions différentes selon l'action (§3.2) : la garde
 * exige une session, le service contrôle la permission et le rôle de chaque action.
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
import { m7ChangeActionParamsSchema, m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { ChangesService } from './changes.service.js';

/** Changements. */
@Controller('api/v1/m7/changes')
export class ChangesController {
  constructor(@Inject(M7_TOKENS.changes) private readonly svc: ChangesService) {}

  @Get()
  @RequirePermission('m7.validation.read')
  list(@Query() q: { status?: string }, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), q);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('m7.change.create')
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

  @Post(':id/impact')
  @HttpCode(200)
  @RequirePermission('m7.change.assess')
  impact(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.analyzeImpact(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  /** Défi de signature `approved` (DC-M0-ESIGN) ; déclaré avant `:id/:action`. */
  @Post(':id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m7.change.approve')
  signChallenge(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.signChallenge(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Post(':id/:action')
  @HttpCode(200)
  @RequireAccess('session')
  act(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, action } = m7ChangeActionParamsSchema.parse(params);
    return this.svc.act(toServiceContext(req), id, action, body);
  }
}
