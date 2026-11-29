/**
 * `/api/v1/m4/rsd/destructions` et `/api/v1/m4/rsd/registers/{kind}` (M4 §7 ; lot M4-16).
 * Champs hors du schéma strict (demande de contrat `2026-11-29-m4-routes-ajoutees`) :
 * `signerPersonId` (personne désignée qui signe la demande) et `wetInkAttachmentId` (signature
 * manuscrite numérisée, QO-33), retirés du corps avant la validation stricte.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m4IdParamsSchema, m4RegisterParamsSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../../common/tokens.js';
import type { M4Services } from '../../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Destructions et registres RSD. */
@Controller('api/v1/m4/rsd')
export class RsdDestructionsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post('destructions')
  @HttpCode(201)
  @RequirePermission('m4.destruction.request')
  plan(@Body() body: unknown, @Req() req: unknown) {
    return this.s.destructions.plan(toServiceContext(req), body);
  }

  @Get('destructions/:id')
  @RequirePermission('m4.destruction.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.destructions.get(toServiceContext(req), idOf(p));
  }

  @Post('destructions/:id/:action/challenge')
  @HttpCode(200)
  @RequirePermission('m4.destruction.read')
  challenge(
    @Param() p: { id: string; action: string },
    @Body() body: { docVersionId: UUID },
    @Req() req: unknown,
  ) {
    const action = p.action === 'declaration' ? 'declaration' : 'request';
    return this.s.destructions.challenge(toServiceContext(req), idOf(p), action, body.docVersionId);
  }

  @Post('destructions/:id/request')
  @HttpCode(200)
  @RequirePermission('m4.destruction.request')
  request(
    @Param() p: unknown,
    @Body() body: { signerPersonId?: UUID } & Record<string, unknown>,
    @Req() req: unknown,
  ) {
    const { signerPersonId, ...rest } = body ?? {};
    return this.s.destructions.request(toServiceContext(req), idOf(p), rest, signerPersonId);
  }

  @Post('destructions/:id/authorization')
  @HttpCode(200)
  @RequirePermission('m4.destruction.request')
  authorization(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.destructions.authorization(toServiceContext(req), idOf(p), body);
  }

  @Post('destructions/:id/perform')
  @HttpCode(200)
  @RequirePermission('m4.destruction.request')
  perform(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.destructions.perform(toServiceContext(req), idOf(p), body);
  }

  @Post('destructions/:id/declaration')
  @HttpCode(200)
  @RequirePermission('m4.destruction.witness')
  declaration(
    @Param() p: unknown,
    @Body() body: { wetInkAttachmentId?: UUID } & Record<string, unknown>,
    @Req() req: unknown,
  ) {
    const { wetInkAttachmentId, ...rest } = body ?? {};
    return this.s.destructions.declaration(
      toServiceContext(req),
      idOf(p),
      rest,
      wetInkAttachmentId,
    );
  }

  @Get('registers/:kind')
  @RequirePermission('m4.rsd_register.export')
  register(@Param() p: unknown, @Query() q: unknown, @Req() req: unknown) {
    const { kind } = m4RegisterParamsSchema.parse(p);
    return this.s.registers.export(toServiceContext(req), kind, q);
  }
}
