/**
 * `POST /api/v1/m2/reports/:id/document` : document de travail du rapport à partir d'un gabarit.
 *
 * @packageDocumentation
 */
import { Body, Controller, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m2DocumentCreatedSchema, m2IdParamsSchema } from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { ReportDocumentService } from './document.service.js';

/** Document d'un rapport. */
@Controller('api/v1/m2')
export class ReportDocumentController {
  constructor(@Inject(M2_TOKENS.documents) private readonly svc: ReportDocumentService) {}

  @Post('reports/:id/note-to-reviewer')
  @RequirePermission('m2.submission.transmit')
  async noteToReviewer(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return this.svc.createNoteToReviewer(toServiceContext(req), id as UUID);
  }

  @Post('reports/:id/document')
  @RequirePermission('m2.report.edit')
  async create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2DocumentCreatedSchema.parse(
      await this.svc.create(toServiceContext(req), id as UUID, body),
    );
  }
}
