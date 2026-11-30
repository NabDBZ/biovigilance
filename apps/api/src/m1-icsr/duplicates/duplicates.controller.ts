/**
 * Endpoints des doublons (lot M1-18) : `POST /intakes/{id}/duplicate-check`, `GET /duplicates`,
 * `POST /duplicates/{id}/decision`, et `POST /cases/{id}/duplicate-check` (dépistage d'un cas,
 * hors catalogue : demande de contrat jointe).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { caseIdParamsSchema, duplicateListQuerySchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_DUPLICATE_TOKENS } from './duplicates.providers.js';
import type { DuplicateService } from './duplicate.service.js';

const idParams = z.object({ id: z.string().uuid() });

/** Doublons. */
@Controller('api/v1/m1')
export class DuplicatesController {
  constructor(@Inject(M1_DUPLICATE_TOKENS.service) private readonly dups: DuplicateService) {}

  @Post('intakes/:id/duplicate-check')
  @HttpCode(200)
  @RequirePermission('m1.intake.validate')
  async checkIntake(@Param() params: unknown, @Req() req: unknown) {
    return this.dups.checkIntake(toServiceContext(req), idParams.parse(params).id as never);
  }

  @Post('cases/:id/duplicate-check')
  @HttpCode(200)
  @RequirePermission('m1.case.edit')
  async checkCase(@Param() params: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return { items: await this.dups.screenCase(toServiceContext(req), id) };
  }

  @Get('duplicates')
  @RequirePermission('m1.case.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = duplicateListQuerySchema.parse(query);
    return this.dups.list(toServiceContext(req), {
      ...(q.decision ? { decision: q.decision } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
  }

  @Post('duplicates/:id/decision')
  @HttpCode(200)
  @RequirePermission('m1.duplicate.decide')
  async decide(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.dups.decide(toServiceContext(req), idParams.parse(params).id as never, body);
  }
}
