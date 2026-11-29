/**
 * `/api/v1/m4/jobs/...` (lot M4-24) : appels du travailleur (file `m4-jobs`) par le compte de
 * service de M4 (`m4.job.run`). Aucune PII rendue.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m4JobDraftBodySchema,
  m4JobFollowUpBodySchema,
  m4JobForecastBodySchema,
  m4JobMonthEndBodySchema,
} from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM4Input } from '../common/platform.js';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

/** Tâches de fond (travailleur). */
@Controller('api/v1/m4/jobs')
export class M4JobsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Get('recall-follow-ups')
  @RequirePermission('m4.job.run')
  pending(@Req() req: unknown) {
    return this.s.jobs.pendingConsignees(toServiceContext(req));
  }

  @Post('recall-follow-ups')
  @HttpCode(200)
  @RequirePermission('m4.job.run')
  followUp(@Body() body: unknown, @Req() req: unknown) {
    const b = parseM4Input(m4JobFollowUpBodySchema, body);
    return this.s.jobs.recordFollowUp(toServiceContext(req), {
      recallId: b.recallId as UUID,
      consigneeId: b.consigneeId as UUID,
      at: b.at,
      ...(b.rank !== undefined ? { rank: b.rank } : {}),
    });
  }

  @Get('shortage-forecast')
  @RequirePermission('m4.job.run')
  presentations(@Req() req: unknown) {
    return this.s.jobs.presentations(toServiceContext(req));
  }

  @Post('shortage-forecast')
  @HttpCode(200)
  @RequirePermission('m4.job.run')
  forecast(@Body() body: unknown, @Req() req: unknown) {
    const b = parseM4Input(m4JobForecastBodySchema, body);
    return this.s.jobs.forecast(toServiceContext(req), b.productPresentationId as UUID, b.today);
  }

  @Get('rsd-monthly')
  @RequirePermission('m4.job.run')
  facilities(@Req() req: unknown) {
    return this.s.jobs.facilities(toServiceContext(req));
  }

  @Post('rsd-monthly/month-end-count')
  @HttpCode(200)
  @RequirePermission('m4.job.run')
  monthEnd(@Body() body: unknown, @Req() req: unknown) {
    const b = parseM4Input(m4JobMonthEndBodySchema, body);
    return this.s.jobs.scheduleMonthEndCount(
      toServiceContext(req),
      b.facilityLicenceId as UUID,
      b.day,
    );
  }

  @Post('rsd-monthly/draft')
  @HttpCode(200)
  @RequirePermission('m4.job.run')
  draft(@Body() body: unknown, @Req() req: unknown) {
    const b = parseM4Input(m4JobDraftBodySchema, body);
    return this.s.jobs.generateDraft(toServiceContext(req), b.facilityLicenceId as UUID, b.period);
  }
}
