/**
 * Endpoints de la compilation (`POST /reports/:id/compile`, `GET /reports/:id/compilation/:snapshotId`).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2CompilationQuerySchema,
  m2CompilationSnapshotSchema,
  m2IdParamsSchema,
  m2SnapshotParamsSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { fail, parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { CompilationService } from './compilation.service.js';

/** Compilation des rapports. */
@Controller('api/v1/m2')
export class CompilationController {
  constructor(@Inject(M2_TOKENS.compilation) private readonly svc: CompilationService) {}

  @Post('reports/:id/compile')
  @RequirePermission('m2.report.edit')
  async compile(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2CompilationSnapshotSchema.parse(
      await this.svc.compile(toServiceContext(req), id as UUID, body),
    );
  }

  /** Instantané complet (JSON) ; les rendus DOCX et PDF/A passent par le document du rapport. */
  @Get('reports/:id/compilation/:snapshotId')
  @RequirePermission('m2.report.read')
  async get(@Param() params: unknown, @Query() query: unknown, @Req() req: unknown) {
    const { id, snapshotId } = parseInput(m2SnapshotParamsSchema, params);
    const { format } = parseInput(m2CompilationQuerySchema, query);
    if (format !== 'json') fail('VALIDATION', 'snapshot_format_unavailable', { format });
    return this.svc.getSnapshot(toServiceContext(req), id as UUID, snapshotId as UUID);
  }
}
