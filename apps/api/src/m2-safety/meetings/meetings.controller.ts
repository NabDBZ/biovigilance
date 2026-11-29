/**
 * Endpoints des réunions d'innocuité (`/api/v1/m2/safety-meetings`, lot M2-14).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2IdParamsSchema,
  m2SafetyMeetingAgendaSchema,
  m2SafetyMeetingSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { SafetyMeetingService } from './meeting.service.js';

/** Réunions d'innocuité. */
@Controller('api/v1/m2')
export class SafetyMeetingsController {
  constructor(@Inject(M2_TOKENS.meetings) private readonly svc: SafetyMeetingService) {}

  @Get('safety-meetings')
  @RequirePermission('m2.meeting.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Get('safety-meetings/agenda')
  @RequirePermission('m2.meeting.read')
  async agenda(@Req() req: unknown) {
    return m2SafetyMeetingAgendaSchema.parse(await this.svc.agenda(toServiceContext(req)));
  }

  @Post('safety-meetings')
  @RequirePermission('m2.meeting.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2SafetyMeetingSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Post('safety-meetings/:id/minutes')
  @RequirePermission('m2.meeting.manage')
  minutes(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.createMinutes(toServiceContext(req), id as UUID, body);
  }
}
