/**
 * Endpoints des suivis (lot M1-25) : `POST /cases/{id}/follow-ups`, `PATCH /follow-ups/{id}`, et
 * hors catalogue `GET /cases/{id}/follow-ups` et `POST /follow-ups/{id}/received` (demande de
 * contrat jointe).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Req } from '@nestjs/common';
import { isoInstantSchema } from '@biovigil/contracts';
import { caseIdParamsSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_FOLLOWUP_TOKENS } from './followup.providers.js';
import type { FollowUpService } from './followup.service.js';

const idParams = z.object({ id: z.string().uuid() });
const receivedBody = z
  .object({
    significantNewInfo: z.boolean(),
    receivedAt: isoInstantSchema,
    changeSummary: z.string().trim().min(1).max(2000),
  })
  .strict();

/** Suivis. */
@Controller('api/v1/m1')
export class FollowUpController {
  constructor(@Inject(M1_FOLLOWUP_TOKENS.service) private readonly followups: FollowUpService) {}

  @Get('cases/:id/follow-ups')
  @RequirePermission('m1.case.read')
  async list(@Param() params: unknown, @Req() req: unknown) {
    return this.followups.list(toServiceContext(req), caseIdParamsSchema.parse(params).id);
  }

  @Post('cases/:id/follow-ups')
  @HttpCode(201)
  @RequirePermission('m1.followup.manage')
  async create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.followups.create(toServiceContext(req), caseIdParamsSchema.parse(params).id, body);
  }

  @Patch('follow-ups/:id')
  @RequirePermission('m1.followup.manage')
  async update(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.followups.update(toServiceContext(req), idParams.parse(params).id as never, body);
  }

  @Post('follow-ups/:id/received')
  @HttpCode(201)
  @RequirePermission('m1.followup.manage')
  async received(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.followups.recordReceived(
      toServiceContext(req),
      idParams.parse(params).id as never,
      receivedBody.parse(body),
    );
  }
}
