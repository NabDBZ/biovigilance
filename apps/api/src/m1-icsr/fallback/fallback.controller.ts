/**
 * Endpoints du mode dégradé (lot M1-37, hors `M1_ROUTES` : demande de contrat jointe) :
 * `GET /fallback`, `POST /fallback/episodes`, `.../{id}/paper-intakes`, `.../{id}/cioms-sent`,
 * `.../{id}/close`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { isoInstantSchema, uuidSchema } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_FALLBACK_TOKENS } from './fallback.providers.js';
import type { FallbackService } from './fallback.service.js';

const idParams = z.object({ id: uuidSchema });
const declareBody = z
  .object({
    reason: z.string().trim().min(1).max(2000),
    startedAt: isoInstantSchema.optional(),
    drill: z.boolean().optional(),
  })
  .strict();
const paperBody = z
  .object({
    receivedAt: isoInstantSchema,
    channel: z.enum(['fax', 'mail', 'phone', 'email']),
    summary: z.string().trim().min(1).max(20000),
  })
  .strict();
const ciomsBody = z
  .object({
    caseId: uuidSchema,
    sentAt: isoInstantSchema,
    channel: z.enum(['fax', 'mail', 'email']),
    trackingRef: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

/** Mode dégradé. */
@Controller('api/v1/m1/fallback')
export class FallbackController {
  constructor(@Inject(M1_FALLBACK_TOKENS.service) private readonly fallback: FallbackService) {}

  @Get()
  @RequirePermission('m1.intake.read')
  async state(@Req() req: unknown) {
    return this.fallback.state(toServiceContext(req));
  }

  @Post('episodes')
  @HttpCode(201)
  @RequirePermission('m1.case.approve')
  async declare(@Body() body: unknown, @Req() req: unknown) {
    return this.fallback.declare(toServiceContext(req), declareBody.parse(body));
  }

  @Post('episodes/:id/paper-intakes')
  @HttpCode(201)
  @RequirePermission('m1.intake.import')
  async paper(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.fallback.recordPaperIntake(
      toServiceContext(req),
      idParams.parse(params).id,
      paperBody.parse(body),
    );
  }

  @Post('episodes/:id/cioms-sent')
  @HttpCode(201)
  @RequirePermission('m1.message.submit')
  async cioms(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const b = ciomsBody.parse(body);
    const { caseId, ...rest } = b;
    return this.fallback.recordCiomsSent(
      toServiceContext(req),
      idParams.parse(params).id,
      caseId,
      rest,
    );
  }

  @Post('episodes/:id/close')
  @HttpCode(200)
  @RequirePermission('m1.case.approve')
  async close(@Param() params: unknown, @Req() req: unknown) {
    return this.fallback.close(toServiceContext(req), idParams.parse(params).id);
  }
}
