/**
 * `/api/v1/m4/imports` (M4 §7, §11.3 ; lot M4-04). Dépôt JSON ; le téléversement multipart d'un
 * fichier CSV/JSONL + manifeste passe par l'écran E16 (à brancher).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m4IdParamsSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Imports de M4. */
@Controller('api/v1/m4/imports')
export class ImportsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post()
  @HttpCode(202)
  @RequirePermission('m4.import.upload')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.s.imports.create(toServiceContext(req), body);
  }

  @Get()
  @RequirePermission('m4.import.read')
  async list(@Req() req: unknown) {
    return { items: await this.s.imports.list(toServiceContext(req)) };
  }

  @Get(':id')
  @RequirePermission('m4.import.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.imports.get(toServiceContext(req), idOf(p));
  }

  @Get(':id/errors')
  @RequirePermission('m4.import.read')
  errors(@Param() p: unknown, @Req() req: unknown) {
    return this.s.imports.errors(toServiceContext(req), idOf(p));
  }

  @Post(':id/accept')
  @HttpCode(200)
  @RequirePermission('m4.import.accept')
  accept(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.imports.accept(toServiceContext(req), idOf(p), body ?? {});
  }
}
