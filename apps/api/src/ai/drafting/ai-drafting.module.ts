/**
 * Module Nest du pipeline de génération (IA-01 lot L4) : routes `…/reports/:reportId/ai-drafts`
 * et `POST /api/v1/m2/ai-drafts/process` (compte de service du travailleur, file `m2.ai_draft`).
 *
 * Monté avec les sources IA (lot L3) quand la plateforme et la base sont présentes ; **tout appel**
 * est soumis au flag `m2.ai.asr_drafting.enabled` (valeur prudente `false`) et au fournisseur
 * configuré (`m2.ai.provider`, `disabled` par défaut) : le module monté reste inerte tant que la
 * configuration n'est pas approuvée.
 *
 * Le port {@link DraftSink} (injection dans le document) est enregistré sous
 * {@link AI_DRAFT_SINK} : {@link DocumentDraftSink} (lot L5, dépôt documentaire
 * `DOCUMENT_REPOSITORY`) quand le dépôt est monté, no-op sinon ; `forRoot({ sink })` le remplace.
 *
 * @packageDocumentation
 */
import { createLlmProvider, loadAiEnv, OutboundGuard } from '@biovigil/ai';
import {
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TransferGuard,
  type UUID,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { PrismaTransferGuard } from '@biovigil/documents/package';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { DRAFTING_CONFIG, type DraftingConfig } from './config/drafting.config.js';
import { validateDraftingConfig } from './config/validate.js';
import {
  AiDraftingService,
  type DraftingDeps,
  type DraftTransactionRunner,
} from './drafting.service.js';
import { DOCUMENT_REPOSITORY } from '../../m0-core/documents/tokens.js';
import {
  DocumentDraftSink,
  type DocumentSinkDb,
  type DraftDocumentStore,
} from './document-sink.js';
import { NoopDraftSink, type DraftSink } from './ports.js';
import { PrismaAiDraftSourceRepository, PrismaAiReportReader } from './readers.js';
import { PrismaAiDraftStore } from './store.js';
import { AiReviewModule } from '../review/ai-review.module.js';

/** Jeton du service du pipeline. */
export const AI_DRAFTING_SERVICE = 'biovigil:ai:DraftingService';
/** Jeton du port d'injection dans le document (lot L5). */
export const AI_DRAFT_SINK = 'biovigil:ai:DraftSink';

/** Compte de service synthétique d'exécution (à remplacer par `AI_DRAFT_SERVICE_ACCOUNT_ID`). */
export const SYNTH_AI_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-0000000a1400';

/** Contexte du compte de service qui exécute les brouillons en file. */
export function aiDraftServiceContext(accountId: string): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: ['svc_m2_safety'],
      // Aucun droit documentaire général : l'injection reçoit un contexte restreint
      // (`DocumentDraftSink`, rapport de l'exécution, suggestions IA seulement).
      permissions: new Set([ai.AI_DRAFT_REQUEST_PERMISSION, 'core.task.create']),
    },
    locale: 'fr',
    correlationId: `svc:ai_draft:${Date.now().toString(36)}`,
  };
}

/** Routes du pipeline. */
@Controller('api/v1/m2')
export class AiDraftingController {
  constructor(@Inject(AI_DRAFTING_SERVICE) private readonly s: AiDraftingService) {}

  @Post('reports/:reportId/ai-drafts')
  @HttpCode(202)
  @RequirePermission(ai.AI_DRAFT_REQUEST_PERMISSION)
  request(@Param('reportId') reportId: string, @Body() body: unknown, @Req() req: unknown) {
    return this.s.request(toServiceContext(req), reportId, body);
  }

  @Get('reports/:reportId/ai-drafts')
  @RequirePermission(ai.AI_DRAFT_READ_PERMISSION)
  list(@Param('reportId') reportId: string, @Query() query: unknown, @Req() req: unknown) {
    return this.s.list(toServiceContext(req), reportId, query);
  }

  @Get('reports/:reportId/ai-drafts/:runId')
  @RequirePermission(ai.AI_DRAFT_READ_PERMISSION)
  get(@Param('reportId') reportId: string, @Param('runId') runId: string, @Req() req: unknown) {
    return this.s.get(toServiceContext(req), reportId, runId);
  }

  @Post('reports/:reportId/ai-drafts/sections/:sectionId/regenerate')
  @HttpCode(200)
  @RequirePermission(ai.AI_DRAFT_REQUEST_PERMISSION)
  regenerate(
    @Param('reportId') reportId: string,
    @Param('sectionId') sectionId: string,
    @Body() body: unknown,
    @Req() req: unknown,
  ) {
    return this.s.regenerate(toServiceContext(req), reportId, sectionId, body);
  }

  @Post('ai-drafts/process')
  @HttpCode(200)
  @RequireAccess('service_account')
  process(@Req() req: unknown) {
    return this.s.process(toServiceContext(req));
  }
}

/** Options du module. */
export interface AiDraftingModuleOptions {
  db: unknown;
  env?: Record<string, string | undefined>;
  config?: DraftingConfig;
  /** Port d'injection dans le document (lot L5) ; no-op par défaut. */
  sink?: DraftSink;
  /** Fournisseur (tests) ; `createLlmProvider` selon la configuration par défaut. */
  provider?: DraftingDeps['provider'];
}

/** Module Nest du pipeline. */
@Module({})
export class AiDraftingModule {
  static forRoot(options: AiDraftingModuleOptions): DynamicModule {
    const db = options.db as PrismaClient;
    const env = options.env ?? process.env;
    const config = validateDraftingConfig(options.config ?? DRAFTING_CONFIG);
    const accountId = env['AI_DRAFT_SERVICE_ACCOUNT_ID'] ?? SYNTH_AI_SERVICE_ACCOUNT;
    return {
      module: AiDraftingModule,
      // Relecture, QA et barrière avant la revue (lot L7), même montage que le pipeline.
      imports: [AiReviewModule.forRoot({ db })],
      controllers: [AiDraftingController],
      providers: [
        {
          provide: AI_DRAFT_SINK,
          inject: [{ token: DOCUMENT_REPOSITORY, optional: true }],
          useFactory: (documents: DraftDocumentStore | undefined): DraftSink =>
            options.sink ??
            (documents
              ? new DocumentDraftSink({ db: db as unknown as DocumentSinkDb, documents })
              : new NoopDraftSink()),
        },
        {
          provide: AI_DRAFTING_SERVICE,
          inject: [
            CORE_SERVICE_TOKENS.clock,
            CORE_SERVICE_TOKENS.transactions,
            CORE_SERVICE_TOKENS.audit,
            CORE_SERVICE_TOKENS.authz,
            CORE_SERVICE_TOKENS.settings,
            // Facultatif, comme pour les modules métier (`TasksModule` absent de certains bancs).
            { token: CORE_SERVICE_TOKENS.tasks, optional: true },
            AI_DRAFT_SINK,
            { token: CORE_SERVICE_TOKENS.transferGuard, optional: true },
          ],
          useFactory: (
            clock: Clock,
            transactions: DraftTransactionRunner,
            audit: AuditService,
            authz: AuthzService,
            settings: SettingsService,
            tasks: TaskService | undefined,
            sink: DraftSink,
            transferGuard: TransferGuard | undefined,
          ) => {
            const aiEnv = loadAiEnv(env);
            // Jeton du serveur auto-hébergé : environnement seulement (coffre), jamais le registre.
            const token = aiEnv.AI_SELF_HOSTED_API_TOKEN;
            return new AiDraftingService({
              platform: { clock, transactions, audit, authz, settings, tasks },
              store: new PrismaAiDraftStore(db),
              reports: new PrismaAiReportReader(db),
              sources: new PrismaAiDraftSourceRepository(db),
              guard: new OutboundGuard({
                transferGuard: transferGuard ?? new PrismaTransferGuard({ db: db as never }),
              }),
              provider:
                options.provider ??
                ((s) => createLlmProvider(s, token ? { selfHostedToken: token } : {})),
              sink,
              config,
              env: aiEnv,
              serviceContext: () => aiDraftServiceContext(accountId),
            });
          },
        },
      ],
      exports: [AI_DRAFTING_SERVICE, AI_DRAFT_SINK],
    };
  }
}
