/**
 * Module Nest de la relecture et de la QA (IA-01 §7, lot L7) : routes `…/reports/:reportId/
 * ai-review/**` et `…/ai-draft-sources`, service {@link AiReviewService} exposé sous
 * {@link AI_REVIEW_SERVICE} pour le workflow de M2 (barrière avant `in_review`, mention au
 * manifeste de signature). Importé par `AiDraftingModule` (même montage que le pipeline).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type SettingsService,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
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
import type { PrismaClient } from '@prisma/client';
import { DOCUMENT_REPOSITORY } from '../../m0-core/documents/tokens.js';
import type { DraftDocumentStore } from '../drafting/document-sink.js';
import { PrismaAiDraftSourceRepository, PrismaAiReportReader } from '../drafting/readers.js';
import { PrismaAiDraftStore } from '../drafting/store.js';
import { PrismaReviewDocuments, type ReviewDocumentsDb } from './ports.js';
import { AiReviewService, type ReviewTransactionRunner } from './review.service.js';
import { PrismaAiReviewStore } from './store.js';

/** Jeton du service de relecture (résolu par le montage de M2). */
export const AI_REVIEW_SERVICE = 'biovigil:ai:ReviewService';

/** Routes de la relecture. */
@Controller('api/v1/m2/reports/:reportId')
export class AiReviewController {
  constructor(@Inject(AI_REVIEW_SERVICE) private readonly s: AiReviewService) {}

  @Get('ai-draft-sources')
  @RequirePermission(ai.AI_SOURCE_PREVIEW_PERMISSION)
  sources(@Param('reportId') reportId: string, @Req() req: unknown) {
    return this.s.previewSources(toServiceContext(req), reportId);
  }

  @Get('ai-review')
  @RequirePermission(ai.AI_REVIEW_READ_PERMISSION)
  view(@Param('reportId') reportId: string, @Req() req: unknown) {
    return this.s.view(toServiceContext(req), reportId);
  }

  @Post('ai-review/sections/:sectionId/status')
  @HttpCode(200)
  @RequirePermission(ai.AI_REVIEW_READ_PERMISSION) // transition : permission vérifiée par le service (L8)
  status(
    @Param('reportId') reportId: string,
    @Param('sectionId') sectionId: string,
    @Body() body: unknown,
    @Req() req: unknown,
  ) {
    return this.s.setStatus(toServiceContext(req), reportId, sectionId, body);
  }

  @Post('ai-review/citations/opened')
  @HttpCode(201)
  @RequirePermission(ai.AI_REVIEW_PERMISSION)
  opened(@Param('reportId') reportId: string, @Body() body: unknown, @Req() req: unknown) {
    return this.s.logCitationOpened(toServiceContext(req), reportId, body);
  }

  @Post('ai-review/bibliography')
  @HttpCode(200)
  @RequirePermission(ai.AI_REVIEW_PERMISSION)
  bibliography(@Param('reportId') reportId: string, @Req() req: unknown) {
    return this.s.reapplyBibliography(toServiceContext(req), reportId);
  }
}

/** Module Nest de la relecture. */
@Module({})
export class AiReviewModule {
  static forRoot(options: { db: unknown }): DynamicModule {
    const db = options.db as PrismaClient;
    return {
      module: AiReviewModule,
      controllers: [AiReviewController],
      providers: [
        {
          provide: AI_REVIEW_SERVICE,
          inject: [
            CORE_SERVICE_TOKENS.clock,
            CORE_SERVICE_TOKENS.transactions,
            CORE_SERVICE_TOKENS.audit,
            CORE_SERVICE_TOKENS.authz,
            CORE_SERVICE_TOKENS.settings,
            { token: DOCUMENT_REPOSITORY, optional: true },
          ],
          useFactory: (
            clock: Clock,
            transactions: ReviewTransactionRunner,
            audit: AuditService,
            authz: AuthzService,
            settings: SettingsService,
            documents: DraftDocumentStore | undefined,
          ) =>
            new AiReviewService({
              platform: { clock, transactions, audit, authz, settings },
              store: new PrismaAiReviewStore(db),
              drafts: new PrismaAiDraftStore(db),
              reports: new PrismaAiReportReader(db),
              sources: new PrismaAiDraftSourceRepository(db),
              documents: new PrismaReviewDocuments(
                db as unknown as ReviewDocumentsDb,
                documents ?? unavailableDocuments,
              ),
            }),
        },
      ],
      exports: [AI_REVIEW_SERVICE],
    };
  }
}

/** Dépôt documentaire absent : toute lecture du brouillon est refusée explicitement. */
const unavailableDocuments: DraftDocumentStore = {
  getContent: () => Promise.reject(missing()),
  updateContent: () => Promise.reject(missing()),
};
function missing() {
  return new BiovigilError('INVALID_STATE', 'm2.errors.ai_document_missing');
}
