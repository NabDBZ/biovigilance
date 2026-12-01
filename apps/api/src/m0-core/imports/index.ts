/**
 * Import de la documentation antérieure dans l'API (lots M0-36 à M0-39) : `POST /imports`,
 * `POST /imports/{id}/files`, `POST /imports/{id}/close`, `GET /import-items/{id}`,
 * `POST /import-items/{id}/confirm|exclude` (catalogue M0 §7.2). Ajoutés (demande de contrat
 * `2026-11-29-m0-imports-ui`) : `GET /imports`, `GET /imports/{id}` (lot et items), champ
 * facultatif `filenames` de `POST /imports/{id}/files` (le stockage ne garde aucun nom).
 *
 * L'ingestion s'exécute en processus (adaptateurs : antivirus EICAR, extraction simple, sans
 * OCR) ; en production : ClamAV, Tika, Tesseract derrière les mêmes interfaces, dans le
 * travailleur.
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import {
  confirmImportItemInputSchema,
  m0Api,
  type ApiRouteDef,
  type AuthzService,
  type UUID,
} from '@biovigil/contracts';
import { PrismaImportService, type ImportServiceDeps } from '@biovigil/documents/import';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { CORE_SERVICE_TOKENS } from '../core.module/index.js';
import type { PlatformServices } from '../platform/index.js';

const SERVICE = 'biovigil:api:ImportService';

/** Adaptateurs externes de l'import. */
export type ImportAdapters = Pick<ImportServiceDeps, 'scanner' | 'extractor' | 'ocr' | 'msg'>;

/** Corps de `POST /imports/{id}/files` (avec les noms d'origine facultatifs). */
export const addFilesBodySchema = m0Api.importAddFilesBodySchema
  .extend({ filenames: z.record(z.string().uuid(), z.string().trim().min(1).max(255)).optional() })
  .strict();

type ItemRow = Awaited<ReturnType<PrismaImportService['getItem']>>;

/** Vue d'un item. */
export function itemView(i: ItemRow) {
  return m0Api.importItemViewSchema.parse({
    id: i.id,
    batchId: i.batchId,
    ...(i.parentItemId ? { parentItemId: i.parentItemId } : {}),
    originalFilename: i.originalFilename,
    fileId: i.fileId,
    sha256: i.sha256,
    mime: i.mime,
    status: i.status,
    ocrApplied: i.ocrApplied,
    ...(i.ocrConfidence !== null ? { ocrConfidence: i.ocrConfidence } : {}),
    ...(i.detectedLanguage ? { detectedLanguage: i.detectedLanguage } : {}),
    piiSuspected: i.piiSuspected,
    ...(i.duplicateOfItemId ? { duplicateOfItemId: i.duplicateOfItemId } : {}),
    ...(Array.isArray(i.suggestions) ? { suggestions: i.suggestions } : {}),
    ...(i.confirmedDocumentId ? { confirmedDocumentId: i.confirmedDocumentId } : {}),
  });
}

function batchView(b: {
  id: string;
  number: string;
  sourceDescription: string;
  status: string;
  counts: unknown;
  transferRecordDocumentId: string | null;
  createdAt: Date;
  completedAt: Date | null;
}) {
  return m0Api.importBatchViewSchema.parse({
    id: b.id,
    number: b.number,
    sourceDescription: b.sourceDescription,
    status: b.status,
    counts: b.counts ?? {},
    ...(b.transferRecordDocumentId ? { transferRecordDocumentId: b.transferRecordDocumentId } : {}),
    createdAt: b.createdAt.toISOString(),
    ...(b.completedAt ? { completedAt: b.completedAt.toISOString() } : {}),
  });
}

const BASE = '/api/v1/m0';
/** Endpoints ajoutés (OpenAPI). */
export const IMPORT_EXTRA_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/imports`,
    operationId: 'listImportBatches',
    summary: "Lister les lots d'import",
    access: 'core.import.review',
    responses: [
      { status: 200, description: 'Succès', schema: z.array(m0Api.importBatchViewSchema) },
    ],
    tags: ['imports'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/imports/{id}`,
    operationId: 'getImportBatch',
    summary: "Consulter un lot d'import et ses items",
    access: 'core.import.review',
    request: { params: m0Api.idParamsSchema },
    responses: [
      {
        status: 200,
        description: 'Succès',
        schema: m0Api.importBatchViewSchema.extend({ items: z.array(m0Api.importItemViewSchema) }),
      },
    ],
    tags: ['imports'],
  },
];

/** Lots d'import. */
@Controller('api/v1/m0')
export class ImportsController {
  constructor(@Inject(SERVICE) private readonly service: PrismaImportService) {}

  @Get('imports')
  @RequirePermission('core.import.review')
  async list(@Req() req: unknown) {
    return (await this.service.listBatches(toServiceContext(req))).map(batchView);
  }

  @Post('imports')
  @HttpCode(201)
  @RequirePermission('core.import.run')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const input = m0Api.createImportBodySchema.parse(body);
    return this.service.createBatch(toServiceContext(req), {
      sourceDescription: input.sourceDescription,
      ...(input.procedureDocumentId ? { procedureDocumentId: input.procedureDocumentId } : {}),
    });
  }

  @Get('imports/:id')
  @RequirePermission('core.import.review')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const b = await this.service.getBatch(toServiceContext(req), id);
    return { ...batchView(b), items: b.items.map(itemView) };
  }

  @Post('imports/:id/files')
  @HttpCode(200)
  @RequirePermission('core.import.run')
  async addFiles(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = addFilesBodySchema.parse(body);
    return this.service.addFiles(
      toServiceContext(req),
      id,
      input.fileIds as UUID[],
      input.filenames ?? {},
    );
  }

  @Post('imports/:id/close')
  @HttpCode(200)
  @RequirePermission('core.import.run')
  async close(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.closeBatch(toServiceContext(req), id);
  }

  @Get('import-items/:id')
  @RequirePermission('core.import.review')
  async item(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return itemView(await this.service.getItem(toServiceContext(req), id));
  }

  @Post('import-items/:id/confirm')
  @HttpCode(200)
  @RequirePermission('core.import.review')
  async confirm(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.confirmItem(
      toServiceContext(req),
      id,
      confirmImportItemInputSchema.parse(body),
    );
  }

  @Post('import-items/:id/exclude')
  @HttpCode(204)
  @RequirePermission('core.import.review')
  async exclude(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    await this.service.excludeItem(toServiceContext(req), id, reason);
  }
}

/** Module Nest de l'import. */
@Module({})
export class ImportsApiModule {
  static forRoot(deps: {
    db: PrismaClient;
    platform: PlatformServices;
    repository: DocumentRepository;
    adapters?: ImportAdapters;
    now?: () => Date;
  }): DynamicModule {
    return {
      module: ImportsApiModule,
      controllers: [ImportsController],
      providers: [
        {
          provide: SERVICE,
          inject: [CORE_SERVICE_TOKENS.authz],
          useFactory: (authz: AuthzService) =>
            new PrismaImportService({
              db: deps.db,
              audit: deps.platform.audit,
              events: deps.platform.events,
              authz,
              store: deps.platform.store,
              repository: deps.repository,
              ...(deps.adapters ?? {}),
              ...(deps.now ? { now: deps.now } : {}),
            }),
        },
      ],
      exports: [SERVICE],
    };
  }
}
