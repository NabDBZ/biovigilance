/**
 * Endpoints du récit (lot M1-24) : brouillon depuis les champs structurés (catalogue
 * `m1DraftNarrative`), enregistrement contrôlé (détecteur de PII) et historique par version.
 *
 * Non monté dans `main.ts` (agent d'intégration) : voir `M1_CONTROLLERS`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import {
  caseIdParamsSchema,
  caseVersionParamsSchema,
  narrativeDraftSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { NarrativeService } from './narrative.service.js';
import { M1_NARRATIVE_TOKENS } from './narrative.providers.js';

/** Récit. */
@Controller('api/v1/m1/cases')
export class NarrativeController {
  constructor(
    @Inject(M1_NARRATIVE_TOKENS.narrative) private readonly narrative: NarrativeService,
  ) {}

  @Post(':id/versions/:v/narrative/draft')
  @HttpCode(200)
  @RequirePermission('m1.case.edit')
  async draft(@Param() params: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const d = await this.narrative.draft(toServiceContext(req), id, v);
    return narrativeDraftSchema.parse({ narrativeEn: d.narrativeEn, narrativeFr: d.narrativeFr });
  }

  @Put(':id/versions/:v/narrative')
  @HttpCode(200)
  @RequirePermission('m1.case.edit')
  async save(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    return this.narrative.save(toServiceContext(req), id, v, body as never);
  }

  @Get(':id/narrative/history')
  @RequirePermission('m1.case.read')
  async history(@Param() params: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return this.narrative.history(toServiceContext(req), id);
  }
}
