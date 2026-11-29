/**
 * Endpoints Loi 25 : incidents de confidentialité et registre (`/api/v1/m7/privacy/...`, §7).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m7IdParamsSchema, m7IncidentActionParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../../common/tokens.js';
import type { IncidentsService } from './incidents.service.js';

/** Incidents de confidentialité. */
@Controller('api/v1/m7/privacy')
export class IncidentsController {
  constructor(@Inject(M7_TOKENS.incidents) private readonly svc: IncidentsService) {}

  @Get('incidents')
  @RequirePermission('m7.privacy_incident.read')
  list(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req));
  }

  @Get('incidents/:id')
  @RequirePermission('m7.privacy_incident.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.get(toServiceContext(req), m7IdParamsSchema.parse(params).id);
  }

  @Post('incidents')
  @HttpCode(201)
  @RequirePermission('m7.privacy_incident.report')
  report(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.report(toServiceContext(req), body);
  }

  @Post('incidents/:id/:action')
  @HttpCode(200)
  @RequirePermission('m7.privacy_incident.manage')
  act(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, action } = m7IncidentActionParamsSchema.parse(params);
    return this.svc.act(toServiceContext(req), id, action, body);
  }

  @Get('register/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @RequirePermission('m7.privacy_register.export')
  async export(@Req() req: unknown) {
    return (await this.svc.exportRegister(toServiceContext(req))).content;
  }
}
