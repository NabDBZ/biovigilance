/**
 * Comparaison de versions (M0 §7.2 `compareVersions` ; lot M0-33) :
 * `GET /api/v1/m0/document-versions/compare?from=…&to=…` → `VersionDiff` (blocs, mots, champs).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { m0Api, versionDiffSchema, type UUID } from '@biovigil/contracts';
import type { PrismaDocumentService } from '@biovigil/documents/lifecycle';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { DOCUMENT_SERVICE } from './tokens.js';

/** Comparaison de versions. */
@Controller('api/v1/m0/document-versions')
export class DocumentCompareController {
  constructor(@Inject(DOCUMENT_SERVICE) private readonly service: PrismaDocumentService) {}

  @Get('compare')
  @RequirePermission('core.document.read')
  async compare(@Query() raw: unknown, @Req() req: unknown) {
    const q = m0Api.compareQuerySchema.parse(raw);
    return versionDiffSchema.parse(
      await this.service.compare(toServiceContext(req), q.from as UUID, q.to as UUID),
    );
  }
}
