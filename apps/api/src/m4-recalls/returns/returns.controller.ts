/**
 * `/api/v1/m4/returns` et `/api/v1/m4/written-orders` (M4 §7 ; lot M4-10).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m4IdParamsSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Retours et commandes écrites. */
@Controller('api/v1/m4')
export class ReturnsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post('returns')
  @HttpCode(201)
  @RequirePermission('m4.return.authorize')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.s.returns.create(toServiceContext(req), body);
  }

  @Get('returns/:id')
  @RequirePermission('m4.return.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.returns.get(toServiceContext(req), idOf(p));
  }

  @Post('returns/:id/authorize')
  @HttpCode(200)
  @RequirePermission('m4.return.authorize')
  authorize(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.returns.authorize(toServiceContext(req), idOf(p), body);
  }

  @Post('returns/:id/receive')
  @HttpCode(200)
  @RequirePermission('m4.return.authorize')
  receive(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.returns.receive(toServiceContext(req), idOf(p), body);
  }

  @Post('returns/:id/qa-decision/challenge')
  @HttpCode(200)
  @RequirePermission('m4.return.qa_decide')
  qaChallenge(
    @Param() p: unknown,
    @Body() body: { qaEvaluation: string; disposition: string },
    @Req() req: unknown,
  ) {
    return this.s.returns.qaChallenge(toServiceContext(req), idOf(p), body);
  }

  @Post('returns/:id/qa-decision')
  @HttpCode(200)
  @RequirePermission('m4.return.qa_decide')
  qaDecision(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.returns.qaDecision(toServiceContext(req), idOf(p), body);
  }

  @Post('written-orders/challenge')
  @HttpCode(200)
  @RequirePermission('m4.written_order.sign')
  orderChallenge(@Body() body: Record<string, unknown>, @Req() req: unknown) {
    return this.s.returns.writtenOrderChallenge(toServiceContext(req), body);
  }

  @Post('written-orders')
  @HttpCode(201)
  @RequirePermission('m4.written_order.sign')
  order(@Body() body: unknown, @Req() req: unknown) {
    return this.s.returns.writtenOrder(toServiceContext(req), body);
  }
}
