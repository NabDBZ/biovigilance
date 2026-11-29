/**
 * Endpoints du mode inspecteur (`POST /inspections/:id/sessions`, `DELETE /sessions/:id`,
 * `POST /sessions/:id/copies`, §7) : la session elle-même est tenue par M0 (INT-08).
 *
 * @packageDocumentation
 */
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { InspectorService } from './inspector.service.js';

/** Sessions inspecteur. */
@Controller('api/v1/m7')
export class InspectorController {
  constructor(@Inject(M7_TOKENS.inspector) private readonly svc: InspectorService) {}

  @Get('inspections/:id/sessions')
  @RequirePermission('m7.inspection.manage')
  list(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.listSessions(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Post('inspections/:id/sessions')
  @HttpCode(201)
  @RequirePermission('m7.inspector_session.open')
  open(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.open(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }

  @Delete('sessions/:id')
  @RequirePermission('m7.inspector_session.open')
  revoke(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.revoke(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Post('sessions/:id/copies')
  @HttpCode(201)
  @RequirePermission('m7.inspector_session.open')
  copy(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.copy(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
