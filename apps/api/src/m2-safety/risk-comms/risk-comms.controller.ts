/**
 * Endpoints des communications sur les risques (`/api/v1/m2/risk-communications`, lot M2-20).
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
import type { UUID } from '@biovigil/contracts';
import { m2IdParamsSchema, m2RiskCommunicationSchema } from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { RiskCommunicationService } from './risk-comm.service.js';

const idOf = (params: unknown) => parseInput(m2IdParamsSchema, params).id as UUID;

/** Communications sur les risques. */
@Controller('api/v1/m2')
export class RiskCommunicationsController {
  constructor(@Inject(M2_TOKENS.riskComms) private readonly svc: RiskCommunicationService) {}

  @Get('risk-communications')
  @RequirePermission('m2.risk_comm.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Post('risk-communications')
  @RequirePermission('m2.risk_comm.edit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2RiskCommunicationSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Get('risk-communications/:id')
  @RequirePermission('m2.risk_comm.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.get(toServiceContext(req), idOf(params));
  }

  @Patch('risk-communications/:id')
  @RequirePermission('m2.risk_comm.edit')
  async patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RiskCommunicationSchema.parse(
      await this.svc.patch(toServiceContext(req), idOf(params), body),
    );
  }

  @Post('risk-communications/:id/draft')
  @RequirePermission('m2.risk_comm.edit')
  draft(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.createDraft(toServiceContext(req), idOf(params), body);
  }

  @Post('risk-communications/:id/sign-challenge')
  @RequirePermission('m2.risk_comm.sign')
  challenge(@Param() params: unknown, @Req() req: unknown) {
    return this.svc.signChallenge(toServiceContext(req), idOf(params));
  }

  @Post('risk-communications/:id/transition')
  @HttpCode(200)
  @RequirePermission('m2.risk_comm.edit')
  async transition(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RiskCommunicationSchema.parse(
      await this.svc.transition(toServiceContext(req), idOf(params), body),
    );
  }

  @Post('risk-communications/:id/distribution-report')
  @HttpCode(200)
  @RequirePermission('m2.risk_comm.transmit')
  async report(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RiskCommunicationSchema.parse(
      await this.svc.reportDistribution(toServiceContext(req), idOf(params), body),
    );
  }
}
