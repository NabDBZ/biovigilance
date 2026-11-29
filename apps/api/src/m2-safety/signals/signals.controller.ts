/**
 * Endpoints du registre des signaux (`/api/v1/m2/signals`, lot M2-11).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2ActionParamsSchema,
  m2IdParamsSchema,
  m2SignalActionSchema,
  m2SignalSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { SignalService } from './signal.service.js';

const challengeBody = z.object({ meaning: z.enum(['reviewed', 'approved']) }).strict();

/** Signaux. */
@Controller('api/v1/m2')
export class SignalsController {
  constructor(@Inject(M2_TOKENS.signals) private readonly svc: SignalService) {}

  @Get('signals')
  @RequirePermission('m2.signal.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Post('signals')
  @RequirePermission('m2.signal.create')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2SignalSchema.parse(await this.svc.create(toServiceContext(req), body));
  }

  @Get('signals/:id')
  @RequirePermission('m2.signal.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.get(toServiceContext(req), id as UUID);
  }

  @Post('signals/:id/sign-challenge')
  @RequirePermission('m2.signal.read')
  challenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    const { meaning } = parseInput(challengeBody, body);
    return this.svc.signChallenge(toServiceContext(req), id as UUID, meaning);
  }

  @Post('signals/:id/validate')
  @RequirePermission('m2.signal.validate')
  async validate(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalSchema.parse(await this.svc.validate(toServiceContext(req), id as UUID, body));
  }

  @Post('signals/:id/assess')
  @RequirePermission('m2.signal.validate')
  async assess(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalSchema.parse(await this.svc.assess(toServiceContext(req), id as UUID, body));
  }

  @Post('signals/:id/decide')
  @RequirePermission('m2.signal.decide')
  async decide(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalSchema.parse(await this.svc.decide(toServiceContext(req), id as UUID, body));
  }

  @Post('signals/:id/close')
  @RequirePermission('m2.signal.decide')
  async close(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalSchema.parse(await this.svc.close(toServiceContext(req), id as UUID, body));
  }

  @Post('signals/:id/reopen')
  @RequirePermission('m2.signal.validate')
  async reopen(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalSchema.parse(await this.svc.reopen(toServiceContext(req), id as UUID, body));
  }

  @Post('signals/:id/actions')
  @RequirePermission('m2.signal.action_manage')
  async addAction(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SignalActionSchema.parse(
      await this.svc.addAction(toServiceContext(req), id as UUID, body),
    );
  }

  @Patch('signals/:id/actions/:actionId')
  @RequirePermission('m2.signal.action_manage')
  async patchAction(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, actionId } = parseInput(m2ActionParamsSchema, params);
    return m2SignalActionSchema.parse(
      await this.svc.patchAction(toServiceContext(req), id as UUID, actionId as UUID, body),
    );
  }
}
