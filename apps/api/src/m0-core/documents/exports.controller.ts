/**
 * Export d'une version (M0 §7.2 `exportVersion` ; lot M0-27) :
 * `POST /api/v1/m0/document-versions/{id}/exports` `{format: 'docx' | 'pdfa', language?}` →
 * `{fileId, sha256}`. Le PDF/A est le rendu WORM d'une version signée (page de signatures
 * comprise) ; le DOCX est produit à la demande (filigrane si la version n'est pas signée).
 * Chaque export est audité (`export`) et publié (`core.export.generated`).
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m0Api, storedFileSchema, type UUID } from '@biovigil/contracts';
import type { PdfRenditionService } from '@biovigil/documents/render/pdf';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { DOCUMENT_RENDITIONS } from './tokens.js';

/** Exports des versions. */
@Controller('api/v1/m0/document-versions')
export class DocumentExportsController {
  constructor(@Inject(DOCUMENT_RENDITIONS) private readonly renditions: PdfRenditionService) {}

  @Post(':id/exports')
  @HttpCode(200)
  @RequirePermission('core.document.export')
  async export(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.versionExportBodySchema.parse(body);
    const ctx = toServiceContext(req);
    const out =
      input.format === 'pdfa'
        ? await this.renditions.exportPdfA(ctx, id as UUID)
        : await this.renditions.exportDocx(ctx, id as UUID, {
            ...(input.language ? { language: input.language } : {}),
          });
    return storedFileSchema.parse({ fileId: out.fileId, sha256: out.sha256 });
  }
}
