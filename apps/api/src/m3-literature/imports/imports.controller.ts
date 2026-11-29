/**
 * Endpoints de l'import manuel (lot M3-06) : `POST /runs/:id/import` ; route locale
 * `GET /runs/:id/import-instructions` (étape 1 de l'assistant).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m3IdParamsSchema } from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import { runView } from '../runs/runs.controller.js';
import type { ImportService } from './import.service.js';

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Import manuel. */
@Controller('api/v1/m3')
export class ImportsController {
  constructor(@Inject(M3_TOKENS.imports) private readonly imports: ImportService) {}

  @Get('runs/:id/import-instructions')
  @RequirePermission('m3.run.import')
  async instructions(@Param() params: unknown, @Req() req: unknown) {
    return this.imports.instructions(toServiceContext(req), id(params));
  }

  @Post('runs/:id/import')
  @HttpCode(200)
  @RequirePermission('m3.run.import')
  async importRun(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return runView(await this.imports.importRun(toServiceContext(req), id(params), body));
  }
}
