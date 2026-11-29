/**
 * Endpoints des mesures prises à l'étranger (`/api/v1/m2/foreign-actions`, lot M2-16).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2DocumentCreatedSchema,
  m2ForeignActionSchema,
  m2IdParamsSchema,
  m2SubmissionCreatedSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { ForeignActionService } from './foreign-action.service.js';

/** Mesures étrangères. */
@Controller('api/v1/m2')
export class ForeignActionsController {
  constructor(@Inject(M2_TOKENS.foreignActions) private readonly svc: ForeignActionService) {}

  @Post('foreign-actions')
  @RequirePermission('m2.foreign_action.triage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2ForeignActionSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Get('foreign-actions/:id')
  @RequirePermission('m2.foreign_action.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.get(toServiceContext(req), id as UUID);
  }

  @Post('foreign-actions/:id/sign-challenge')
  @RequirePermission('m2.foreign_action.triage')
  challenge(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.signChallenge(toServiceContext(req), id as UUID);
  }

  @Post('foreign-actions/:id/triage')
  @RequirePermission('m2.foreign_action.triage')
  async triage(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ForeignActionSchema.parse(
      await this.svc.triage(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('foreign-actions/:id/qhp-assessment')
  @RequirePermission('m2.foreign_action.assess')
  async assess(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ForeignActionSchema.parse(
      await this.svc.qhpAssessment(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('foreign-actions/:id/notice')
  @RequirePermission('m2.notice.edit')
  async notice(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2DocumentCreatedSchema.parse(
      await this.svc.notice(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('foreign-actions/:id/submit')
  @RequirePermission('m2.submission.transmit')
  async submit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SubmissionCreatedSchema.parse(
      await this.svc.submit(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('foreign-actions/:id/follow-up')
  @RequirePermission('m2.notice.sign')
  async followUp(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SubmissionCreatedSchema.parse(
      await this.svc.followUp(toServiceContext(req), id as UUID, body),
    );
  }
}
