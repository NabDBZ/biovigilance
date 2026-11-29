/**
 * Endpoints du flux des rapports (`/api/v1/m2/reports`, lot M2-08).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2IdParamsSchema,
  m2ReportDetailSchema,
  m2ReportSchema,
  m2SignChallengeBodySchema,
  m2SignificantChangeConclusionResultSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../../common/platform.js';
import { M2_TOKENS } from '../../common/tokens.js';
import type { ReportWorkflowService } from './report-workflow.service.js';

/** Rapports périodiques. */
@Controller('api/v1/m2')
export class ReportsController {
  constructor(@Inject(M2_TOKENS.reports) private readonly svc: ReportWorkflowService) {}

  @Get('reports')
  @RequirePermission('m2.report.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Get('reports/:id')
  @RequirePermission('m2.report.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ReportDetailSchema.parse(await this.svc.get(toServiceContext(req), id as UUID));
  }

  @Post('reports/:id/sign-challenge')
  @RequirePermission('m2.report.edit')
  challenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    const { meaning } = parseInput(m2SignChallengeBodySchema, body);
    return this.svc.signChallenge(toServiceContext(req), id as UUID, meaning);
  }

  @Post('reports/:id/transition')
  @RequirePermission('m2.report.edit')
  async transition(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2ReportSchema.parse(await this.svc.transition(toServiceContext(req), id as UUID, body));
  }

  @Post('reports/:id/significant-change')
  @RequirePermission('m2.report.edit')
  async conclude(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignificantChangeConclusionResultSchema.parse(
      await this.svc.concludeSignificantChange(toServiceContext(req), id as UUID, body),
    );
  }

  @Post('reports/:id/submit')
  @RequirePermission('m2.submission.transmit')
  submit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.submit(toServiceContext(req), id as UUID, body);
  }
}
