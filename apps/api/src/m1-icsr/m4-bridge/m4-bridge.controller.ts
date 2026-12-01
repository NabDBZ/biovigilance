/**
 * `POST /api/v1/m1/cases/{id}/flags` (lot M1-33) : ajout d'un indicateur de situation spéciale
 * (REQ-M1-024, REQ-M1-041) avec alerte à M4. Hors `M1_ROUTES` (demande de contrat jointe).
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { caseIdParamsSchema, specialSituationSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_M4_TOKENS } from './m4-bridge.providers.js';
import type { M4BridgeService } from './m4-bridge.service.js';

const flagBody = z
  .object({
    situation: specialSituationSchema,
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

/** Indicateurs de situation spéciale. */
@Controller('api/v1/m1/cases')
export class M4BridgeController {
  constructor(@Inject(M1_M4_TOKENS.bridge) private readonly bridge: M4BridgeService) {}

  @Post(':id/flags')
  @HttpCode(201)
  @RequirePermission('m1.case.edit')
  async addFlag(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return this.bridge.addFlag(toServiceContext(req), id, flagBody.parse(body));
  }
}
