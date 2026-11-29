/**
 * Endpoints de la causalité (lot M1-23) : matrice produit × réaction, proposition du spécialiste
 * PV (sans écriture) et enregistrement par le médecin évaluateur (`m1PutCausality`).
 *
 * Non monté dans `main.ts` (agent d'intégration) : voir `M1_CONTROLLERS`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { caseVersionParamsSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { CausalityService } from './causality.service.js';
import { M1_CAUSALITY_TOKENS } from './causality.providers.js';

/** Causalité. */
@Controller('api/v1/m1/cases')
export class CausalityController {
  constructor(
    @Inject(M1_CAUSALITY_TOKENS.causality) private readonly causality: CausalityService,
  ) {}

  @Get(':id/versions/:v/causality')
  @RequirePermission('m1.case.read')
  async matrix(@Param() params: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    return this.causality.matrix(toServiceContext(req), id, v);
  }

  @Post(':id/versions/:v/causality/proposal')
  @HttpCode(200)
  @RequirePermission('m1.assessment.propose')
  async propose(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    return this.causality.propose(toServiceContext(req), id, v, body);
  }

  @Put(':id/versions/:v/causality')
  @HttpCode(200)
  @RequirePermission('m1.assessment.confirm')
  async confirm(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    return this.causality.confirm(toServiceContext(req), id, v, body);
  }
}
