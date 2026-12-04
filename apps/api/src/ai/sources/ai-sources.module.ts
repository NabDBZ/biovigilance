/**
 * Module Nest des sources IA (IA-01 lot L3) : contrôleur de lecture `/api/v1/m2/ai/...` et service
 * d'ingestion (exporté pour le pipeline de génération, lot L4).
 *
 * Monté par `app.module.ts` quand la plateforme et la base sont présentes ; **tout appel** est
 * ensuite soumis au flag `m2.ai.asr_drafting.enabled` (valeur prudente `false`), lu à chaque appel
 * par `SettingsService` : le module monté reste inerte tant que le flag n'est pas approuvé.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  pageRequestQuerySchema,
  type AuditService,
  type AuthzService,
  type Clock,
  type ObjectStore,
  type SettingsService,
} from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import {
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Query,
  Req,
  Res,
  type DynamicModule,
} from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { AI_SOURCES_CONFIG, type AiSourcesConfig } from './config/sources.config.js';
import { PdfJsTextExtractor, type PdfTextExtractor } from './extract/pdf-text.js';
import {
  AiSourcesService,
  type AiSourcesPlatform,
  type AiTransactionRunner,
} from './ingestion.service.js';
import { PrismaM3ArticleReader, PrismaM5NoticeReader, type SourceReadDb } from './readers.js';
import { PrismaAiSourceStore } from './store.js';

/** Jeton du service des sources IA. */
export const AI_SOURCES_SERVICE = 'biovigil:ai:SourcesService';

/** Réponse Fastify minimale (en-têtes et statut). */
interface FileReply {
  header(name: string, value: string): unknown;
  status(code: number): unknown;
}

/** Lecture des sources et passages (visionneuse, lot L6). */
@Controller('api/v1/m2/ai')
export class AiSourcesController {
  constructor(@Inject(AI_SOURCES_SERVICE) private readonly s: AiSourcesService) {}

  @Get('sources/:documentId/passages')
  @RequirePermission(aiSources.AI_SOURCE_READ_PERMISSION)
  async list(
    @Param('documentId') documentId: string,
    @Query() query: unknown,
    @Req() req: unknown,
  ) {
    const page = pageRequestQuerySchema.safeParse(query ?? {});
    if (!page.success) throw new BiovigilError('VALIDATION', 'm2.errors.ai_invalid_input');
    return this.s.listPassages(toServiceContext(req), documentId, {
      ...(page.data.cursor ? { cursor: page.data.cursor } : {}),
      ...(page.data.limit ? { limit: page.data.limit } : {}),
    });
  }

  /**
   * PDF d'une source (`aiGetSourceFile`) : octets `application/pdf` en ligne, ou 303 vers la vue
   * filigranée de M3 pour une copie M3 (le navigateur suit la redirection avec la même session).
   */
  @Get('sources/:documentId/file')
  @RequirePermission(aiSources.AI_SOURCE_READ_PERMISSION)
  async file(
    @Param('documentId') documentId: string,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: FileReply,
  ) {
    const out = await this.s.getFile(toServiceContext(req), documentId);
    reply.header('cache-control', 'no-store');
    if (out.kind === 'redirect') {
      reply.status(303);
      reply.header('location', out.location);
      return '';
    }
    reply.header('content-type', out.mime);
    reply.header('content-disposition', `inline; filename="${out.fileName}"`);
    reply.header('x-content-type-options', 'nosniff');
    return Buffer.from(out.bytes);
  }

  @Get('passages/:passageId')
  @RequirePermission(aiSources.AI_SOURCE_READ_PERMISSION)
  passage(@Param('passageId') passageId: string, @Req() req: unknown) {
    return this.s.getPassage(toServiceContext(req), passageId);
  }
}

/** Options du module. */
export interface AiSourcesModuleOptions {
  db: unknown;
  config?: AiSourcesConfig;
  extractor?: PdfTextExtractor;
}

/** Module Nest des sources IA. */
@Module({})
export class AiSourcesModule {
  static forRoot(options: AiSourcesModuleOptions): DynamicModule {
    const db = options.db as PrismaClient;
    return {
      module: AiSourcesModule,
      controllers: [AiSourcesController],
      providers: [
        {
          provide: AI_SOURCES_SERVICE,
          inject: [
            CORE_SERVICE_TOKENS.clock,
            CORE_SERVICE_TOKENS.transactions,
            CORE_SERVICE_TOKENS.audit,
            CORE_SERVICE_TOKENS.authz,
            CORE_SERVICE_TOKENS.settings,
            { token: CORE_SERVICE_TOKENS.storage, optional: true },
          ],
          useFactory: (
            clock: Clock,
            transactions: AiTransactionRunner,
            audit: AuditService,
            authz: AuthzService,
            settings: SettingsService,
            storage?: ObjectStore,
          ) => {
            const platform: AiSourcesPlatform = {
              clock,
              transactions,
              audit,
              authz,
              settings,
              ...(storage ? { storage } : {}),
            };
            return new AiSourcesService({
              platform,
              store: new PrismaAiSourceStore(db),
              extractor: options.extractor ?? new PdfJsTextExtractor(),
              m3: new PrismaM3ArticleReader(db as unknown as SourceReadDb),
              m5: new PrismaM5NoticeReader(db as unknown as SourceReadDb),
              config: options.config ?? AI_SOURCES_CONFIG,
            });
          },
        },
      ],
      exports: [AI_SOURCES_SERVICE],
    };
  }
}
