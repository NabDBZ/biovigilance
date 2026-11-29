/**
 * Endpoints MedDRA de M1 (`/api/v1/m1/meddra/...`, catalogue `M1_ROUTES`) : recherche FR/EN,
 * liste des versions, hiérarchie d'un LLT et chargement d'une version (admin_system). La garde de
 * la coquille contrôle la permission de l'endpoint ; le service la contrôle aussi.
 *
 * Non monté dans `main.ts` (agent d'intégration) : voir `M1_CONTROLLERS` (`m1-icsr/index.ts`).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import {
  meddraSearchHitSchema,
  meddraSearchQuerySchema,
  meddraVersionLoadBodySchema,
  meddraVersionViewSchema,
  meddraCodeSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import type { MeddraService } from './meddra.service.js';
import { M1_MEDDRA_TOKENS } from './meddra.providers.js';

const lltParams = z.object({ code: z.coerce.number().pipe(meddraCodeSchema) });
const hierarchyQuery = z.object({
  lang: z.enum(['en', 'fr']).default('en'),
  version: z
    .string()
    .regex(/^\d{1,2}\.\d$/)
    .optional(),
});

/** MedDRA. */
@Controller('api/v1/m1/meddra')
export class MeddraController {
  constructor(@Inject(M1_MEDDRA_TOKENS.meddra) private readonly meddra: MeddraService) {}

  @Get('search')
  @RequirePermission('m1.meddra.read')
  async search(@Query() query: unknown, @Req() req: unknown) {
    const q = meddraSearchQuerySchema.parse(query);
    const hits = await this.meddra.search(toServiceContext(req), q);
    return z.array(meddraSearchHitSchema).parse(hits);
  }

  @Get('versions')
  @RequirePermission('m1.meddra.read')
  async versions(@Req() req: unknown) {
    return z
      .array(meddraVersionViewSchema)
      .parse(await this.meddra.listVersions(toServiceContext(req)));
  }

  @Get('llt/:code/hierarchy')
  @RequirePermission('m1.meddra.read')
  async hierarchy(@Param() params: unknown, @Query() query: unknown, @Req() req: unknown) {
    const { code } = lltParams.parse(params);
    const q = hierarchyQuery.parse(query);
    return this.meddra.hierarchy(toServiceContext(req), code, {
      lang: q.lang,
      ...(q.version ? { version: q.version } : {}),
    });
  }

  @Post('versions')
  @HttpCode(201)
  @RequirePermission('m1.meddra.load')
  async load(@Body() body: unknown, @Req() req: unknown) {
    const input = meddraVersionLoadBodySchema.parse(body);
    const { version } = await this.meddra.loadVersion(toServiceContext(req), {
      version: input.version,
      releasedAt: input.releasedAt,
      fileIds: input.fileIds,
      languages: input.languages,
    });
    return meddraVersionViewSchema.parse(version);
  }
}
