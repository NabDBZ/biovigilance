/**
 * Gabarits et champs fusionnés (M0 §7.2 et §10 ; défaut n° 3 de la démo D1) : `GET /templates`,
 * `POST /templates`, `GET /merge-fields`. Les gabarits sont des documents de type `template` ;
 * la liste respecte l'ACL du dépôt (un gabarit illisible n'est jamais renvoyé).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  BiovigilError,
  createDocumentInputSchema,
  documentViewSchema,
  m0Api,
  type CreateDocumentInput,
} from '@biovigil/contracts';
import type { MergeFieldRegistry } from '@biovigil/documents/merge';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { DOCUMENT_MERGE_REGISTRY, DOCUMENT_REPOSITORY } from './tokens.js';

/** Nombre maximal de gabarits lus (pages de 200). */
const MAX_TEMPLATES = 1000;

/** Gabarits et champs fusionnés. */
@Controller('api/v1/m0')
export class TemplatesController {
  constructor(
    @Inject(DOCUMENT_REPOSITORY) private readonly repository: DocumentRepository,
    @Optional() @Inject(DOCUMENT_MERGE_REGISTRY) private readonly merge?: MergeFieldRegistry | null,
  ) {}

  @Get('templates')
  @RequirePermission('core.document.read')
  async list(@Req() req: unknown) {
    const ctx = toServiceContext(req);
    const out: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.repository.list(ctx, {
        types: ['template'],
        limit: 200,
        ...(cursor ? { cursor } : {}),
      });
      for (const doc of page.items) {
        out.push(
          m0Api.templateViewSchema.parse({
            documentId: doc.id,
            number: doc.number,
            title: doc.title,
            module: doc.module,
            language: doc.language,
            status: (doc.effectiveVersion ?? doc.currentVersion).status,
          }),
        );
      }
      cursor = page.nextCursor;
    } while (cursor && out.length < MAX_TEMPLATES);
    return out;
  }

  @Post('templates')
  @HttpCode(201)
  @RequirePermission('core.template.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const input = createDocumentInputSchema.parse(body) as CreateDocumentInput;
    if (input.type !== 'template') {
      throw new BiovigilError('VALIDATION', 'documents.errors.not_a_template');
    }
    return documentViewSchema.parse(await this.repository.create(toServiceContext(req), input));
  }

  @Get('merge-fields')
  @RequirePermission('core.document.read')
  listMergeFields(@Query() query: unknown) {
    const { namespace } = m0Api.mergeFieldsQuerySchema.parse(query);
    if (!this.merge) return [];
    return this.merge
      .list(namespace ? { namespace } : {})
      .map(({ namespace: ns, key, labelKey, type, pii }) =>
        m0Api.mergeFieldViewSchema.parse({ namespace: ns, key, labelKey, type, pii }),
      );
  }
}
