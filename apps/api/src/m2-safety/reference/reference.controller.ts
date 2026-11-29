/**
 * Endpoints du référentiel et des calendriers (`/api/v1/m2/reference-dates`, `/schedules`).
 * La garde contrôle la permission déclarée au catalogue ; le service la revérifie avec la
 * ressource (ABAC) et valide les corps par les schémas du contrat.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Put, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2EsignBodySchema,
  m2IdParamsSchema,
  m2PeriodsResponseSchema,
  m2SignChallengeBodySchema,
  m2SubstanceParamsSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M2_TOKENS } from '../common/tokens.js';
import { parseInput } from '../common/platform.js';
import type { ReferenceService } from './reference.service.js';

/** Référentiel (IBD) et calendriers. */
@Controller('api/v1/m2')
export class ReferenceController {
  constructor(@Inject(M2_TOKENS.reference) private readonly svc: ReferenceService) {}

  @Get('reference-dates/:substanceId')
  @RequirePermission('m2.reference.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    const { substanceId } = parseInput(m2SubstanceParamsSchema, params);
    return this.svc.getReferenceDate(toServiceContext(req), substanceId as UUID);
  }

  @Put('reference-dates/:substanceId')
  @RequirePermission('m2.reference.manage')
  put(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { substanceId } = parseInput(m2SubstanceParamsSchema, params);
    return this.svc.putReferenceDate(toServiceContext(req), substanceId as UUID, body);
  }

  @Get('schedules')
  @RequirePermission('m2.reference.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listSchedules(toServiceContext(req), query);
  }

  @Post('schedules')
  @RequirePermission('m2.reference.manage')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.createSchedule(toServiceContext(req), body);
  }

  @Get('schedules/:id/periods')
  @RequirePermission('m2.reference.read')
  async periods(@Param() params: unknown, @Query() query: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2PeriodsResponseSchema.parse(
      await this.svc.periods(toServiceContext(req), id as UUID, query),
    );
  }

  @Post('schedules/:id/sign-challenge')
  @RequirePermission('m2.schedule.approve')
  challenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    parseInput(m2SignChallengeBodySchema, body);
    return this.svc.approvalChallenge(toServiceContext(req), id as UUID);
  }

  @Post('schedules/:id/approve')
  @RequirePermission('m2.schedule.approve')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    const { esign } = parseInput(m2EsignBodySchema, body);
    return this.svc.approve(toServiceContext(req), id as UUID, esign);
  }
}
