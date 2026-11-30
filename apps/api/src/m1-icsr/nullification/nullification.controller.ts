/**
 * Endpoints d'annulation (lot M1-28) : défi de signature et `POST /cases/{id}/nullify`.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { caseIdParamsSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M1_NULLIFICATION_TOKENS } from './nullification.providers.js';
import type { NullificationService } from './nullification.service.js';

/** Annulation d'un cas. */
@Controller('api/v1/m1/cases')
export class NullificationController {
  constructor(
    @Inject(M1_NULLIFICATION_TOKENS.service) private readonly nullification: NullificationService,
  ) {}

  @Post(':id/nullify/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.case.nullify')
  async challenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return this.nullification.signChallenge(toServiceContext(req), id, body);
  }

  @Post(':id/nullify')
  @HttpCode(201)
  @RequirePermission('m1.case.nullify')
  async nullify(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return this.nullification.nullify(toServiceContext(req), id, body);
  }
}
