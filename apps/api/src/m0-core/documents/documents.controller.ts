/**
 * Endpoints du dépôt documentaire (M0 §7.2, catalogue `m0Api` ; lot M0-23) sous `/api/v1/m0`.
 * La garde contrôle la permission de l'endpoint ; le service contrôle ensuite la ressource
 * (confidentialité, politiques ABAC) et audite chaque écriture dans sa transaction.
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Delete } from '@nestjs/common';
import {
  documentViewSchema,
  m0Api,
  versionViewSchema,
  type CreateDocumentInput,
  type EntityRef,
  type JsonValue,
  type UUID,
} from '@biovigil/contracts';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { DOCUMENT_REPOSITORY } from './tokens.js';

/** Dépôt documentaire. */
@Controller('api/v1/m0')
export class DocumentsController {
  constructor(@Inject(DOCUMENT_REPOSITORY) private readonly repository: DocumentRepository) {}

  @Post('documents')
  @HttpCode(201)
  @RequirePermission('core.document.create')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const view = await this.repository.create(toServiceContext(req), body as CreateDocumentInput);
    return documentViewSchema.parse(view);
  }

  @Get('documents')
  @RequirePermission('core.document.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = m0Api.documentsQuerySchema.parse(query);
    const entity =
      q.entityModule && q.entityType && q.entityId
        ? ({ module: q.entityModule, type: q.entityType, id: q.entityId } as EntityRef)
        : undefined;
    const page = await this.repository.list(toServiceContext(req), {
      ...(entity ? { entity } : {}),
      ...(q.type ? { types: q.type } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.language ? { language: q.language } : {}),
      ...(q.q ? { q: q.q } : {}),
      ...(q.cursor ? { cursor: q.cursor } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    return { ...page, items: page.items.map((d) => documentViewSchema.parse(d)) };
  }

  @Get('documents/:id')
  @RequirePermission('core.document.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return documentViewSchema.parse(await this.repository.get(toServiceContext(req), id as UUID));
  }

  @Get('document-versions/:id/content')
  @RequirePermission('core.document.read')
  async content(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const out = await this.repository.getContent(toServiceContext(req), id as UUID);
    return m0Api.versionContentSchema.parse(out);
  }

  @Put('document-versions/:id/content')
  @RequirePermission('core.document.edit')
  async updateContent(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.updateContentBodySchema.parse(body);
    const out = await this.repository.updateContent(toServiceContext(req), id as UUID, {
      tiptapJson: input.tiptapJson as JsonValue,
      revision: input.revision,
    });
    return m0Api.revisionResponseSchema.parse(out);
  }

  @Post('documents/:id/versions')
  @HttpCode(201)
  @RequirePermission('core.document.edit')
  async newVersion(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.newVersionBodySchema.parse(body);
    const view = await this.repository.newVersion(toServiceContext(req), id as UUID, input);
    return versionViewSchema.parse(view);
  }

  @Post('documents/:id/links')
  @HttpCode(204)
  @RequirePermission('core.document.edit')
  async link(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.linkBodySchema.parse(body);
    await this.repository.link(
      toServiceContext(req),
      id as UUID,
      input.entity as EntityRef,
      input.role,
    );
  }

  @Delete('documents/:id/links')
  @HttpCode(204)
  @RequirePermission('core.document.edit')
  async unlink(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.unlinkBodySchema.parse(body);
    await this.repository.unlink(
      toServiceContext(req),
      id as UUID,
      input.entity as EntityRef,
      input.reason,
    );
  }
}
