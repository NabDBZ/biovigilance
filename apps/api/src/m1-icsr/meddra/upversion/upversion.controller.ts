/**
 * Endpoints du changement de version MedDRA (lot M1-14) : défi de signature, activation signée
 * par `pv_head` (rapport d'impact en réponse), aperçu du rapport d'impact et recodage de la
 * version brouillon d'un cas ouvert.
 *
 * Non monté dans `main.ts` (agent d'intégration) : voir `M1_CONTROLLERS`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  m1SignChallengeResultSchema,
  meddraActivateBodySchema,
  meddraActivationResultSchema,
  meddraVersionParamsSchema,
} from '@biovigil/contracts/m1';
import { uuidSchema } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_MEDDRA_TOKENS } from '../meddra.providers.js';
import type { MeddraUpversionService } from './upversion.service.js';

const caseParams = z.object({ id: uuidSchema });

/** Changement de version MedDRA. */
@Controller('api/v1/m1')
export class MeddraUpversionController {
  constructor(
    @Inject(M1_MEDDRA_TOKENS.upversion) private readonly upversion: MeddraUpversionService,
  ) {}

  @Post('meddra/versions/:version/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.meddra.activate')
  async challenge(@Param() params: unknown, @Req() req: unknown) {
    const { version } = meddraVersionParamsSchema.parse(params);
    return m1SignChallengeResultSchema.parse(
      await this.upversion.activationChallenge(toServiceContext(req), version),
    );
  }

  @Post('meddra/versions/:version/activate')
  @HttpCode(200)
  @RequirePermission('m1.meddra.activate')
  async activate(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { version } = meddraVersionParamsSchema.parse(params);
    const { esign } = meddraActivateBodySchema.parse(body);
    const r = await this.upversion.activate(toServiceContext(req), version, esign);
    return meddraActivationResultSchema.parse({
      version: r.version,
      ...(r.previousVersion ? { previousVersion: r.previousVersion } : {}),
      impact: r.impact,
    });
  }

  @Get('meddra/versions/:version/impact')
  @RequirePermission('m1.meddra.read')
  async impact(@Param() params: unknown, @Req() req: unknown) {
    const { version } = meddraVersionParamsSchema.parse(params);
    return this.upversion.impact(toServiceContext(req), version);
  }

  @Post('cases/:id/meddra-recode')
  @HttpCode(200)
  @RequirePermission('m1.case.code')
  async recode(@Param() params: unknown, @Req() req: unknown) {
    const { id } = caseParams.parse(params);
    return this.upversion.recodeOpenVersion(toServiceContext(req), id);
  }
}
