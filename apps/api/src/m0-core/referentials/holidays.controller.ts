/**
 * Endpoints des jours fériés (M0 §7.2 ; lot M0-42) : liste des jours approuvés, proposition par
 * demande de changement (202), liste des demandes, approbation ou rejet par une seconde personne.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { m0Api } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { HolidayCalendarService } from './holiday.service.js';
import { HOLIDAY_SERVICE } from './tokens.js';

/** Jours fériés. */
@Controller('api/v1/m0/holidays')
export class HolidaysController {
  constructor(@Inject(HOLIDAY_SERVICE) private readonly holidays: HolidayCalendarService) {}

  @Get()
  @RequirePermission('core.holiday.manage')
  async list(@Query() query: unknown) {
    const q = m0Api.holidaysQuerySchema.parse(query);
    return this.holidays.list({
      ...(q.calendar ? { calendar: q.calendar } : {}),
      ...(q.year ? { year: q.year } : {}),
    });
  }

  @Post()
  @HttpCode(202)
  @RequirePermission('core.holiday.manage')
  async propose(@Body() body: unknown, @Req() req: unknown) {
    return m0Api.changeRequestCreatedSchema.parse(
      await this.holidays.propose(toServiceContext(req), body),
    );
  }

  @Get('changes')
  @RequirePermission('core.holiday.manage')
  async changes(@Query() query: unknown, @Req() req: unknown) {
    const { cursor, limit, status } = m0Api.referentials.holidayChangesQuerySchema.parse(query);
    return this.holidays.listChanges(toServiceContext(req), status ? { status } : {}, {
      ...(cursor ? { cursor } : {}),
      ...(limit ? { limit } : {}),
    });
  }

  @Post('changes/:id/approve')
  @HttpCode(200)
  @RequirePermission('core.holiday.manage')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    return m0Api.holidayViewSchema.parse(
      await this.holidays.approve(toServiceContext(req), id, reason),
    );
  }

  @Post('changes/:id/reject')
  @HttpCode(200)
  @RequirePermission('core.holiday.manage')
  async reject(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    return m0Api.configChangeViewSchema.parse(
      await this.holidays.reject(toServiceContext(req), id, reason),
    );
  }
}
