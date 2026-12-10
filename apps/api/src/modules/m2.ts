/**
 * Montage de M2 (rapports périodiques et signaux) dans l'API réelle : services du socle par les
 * jetons globaux (décision 2026-11-29b, `PlatformTokensModule`), dépôt PostgreSQL `m2_*`,
 * transactions du socle, règles de signature des instantanés de M2 déclarées à `@biovigil/esign`,
 * abonnements de M2 sur le bus (consommateurs hébergés par l'API, décision AM).
 *
 * Échanges avec les autres modules, en processus et par leurs services publics (jamais par leur
 * base), sous le compte de service `svc_m2_safety` :
 * - **M6** : `SubmissionService.request` (même contrat que `POST /api/v1/m6/submissions`, INT-02) ;
 * - **M3** : `PeriodSummaryService.get` (même contrat que `GET /api/v1/m3/period-summary`) ;
 * - **M1** : l'API agrégée (`GET /api/v1/m1/aggregate/cases`, DC-M2-03) n'est pas encore servie
 *   par M1 dans l'API : client HTTP si `M2_M1_BASE_URL` est fourni, sinon la compilation et la
 *   détection sont refusées explicitement (`m2.errors.m1_not_connected`).
 *
 * Variables : `M2_SERVICE_ACCOUNT_ID` (défaut : compte synthétique), `M2_M1_BASE_URL` et
 * `M2_SERVICE_TOKEN` (facultatifs).
 *
 * @packageDocumentation
 */
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  CORE_SERVICE_TOKENS,
  isBiovigilError,
  type AuditService,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EsignService,
  type EventBus,
  type ExportService,
  type ModuleCode,
  type ObjectStore,
  type RequestContext,
  type SearchRecordService,
  type SettingsService,
  type TaskService,
  type UUID,
} from '@biovigil/contracts';
import { M2_MANIFEST, M2_ROUTES } from '@biovigil/contracts/m2';
import type { DocumentRepository } from '@biovigil/documents/repository';
import type { SigningRuleRegistry } from '@biovigil/esign';
import type { PrismaClient } from '@prisma/client';
import { HttpM1AggregateClient } from '../m2-safety/adapters/m1/m1-client.js';
import type { M3LiteraturePort } from '../m2-safety/adapters/m3/m3-client.js';
import type { M6SubmissionPort } from '../m2-safety/adapters/m6/m6-client.js';
import { fail, withDay0Evidence, type M2Platform } from '../m2-safety/common/platform.js';
import { M2_SIGNING_RULES } from '../m2-safety/common/signing-rules.js';
import { M2SafetyModule } from '../m2-safety/m2-safety.module.js';
import { PrismaM2Store } from '../m2-safety/store/prisma-store.js';
import type { PeriodSummaryService } from '../m3-literature/period-summary/period-summary.service.js';
import { M3_TOKENS } from '../m3-literature/common/tokens.js';
import { M6_TOKENS } from '../m6-submissions/common/tokens.js';
import type { SubmissionService } from '../m6-submissions/submissions/submission.service.js';
import type { BusinessModuleFactory } from './index.js';
import { DOCUMENT_REPOSITORY } from '../m0-core/documents/tokens.js';
import { M1_MEDDRA_TOKENS } from '../m1-icsr/meddra/meddra.providers.js';
import type { MeddraService } from '../m1-icsr/meddra/meddra.service.js';
import type { DocumentVersionPort } from '../m2-safety/signals/signal.service.js';
import { AI_REVIEW_SERVICE } from '../ai/review/ai-review.module.js';
import type { AiReviewGatePort } from '../m2-safety/reports/workflow/ai-review-gate.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import { M2_AGGREGATE_READERS } from '../m2-safety/aggregate/readers.js';

/** Compte de service synthétique de M2 (à remplacer par le compte réel, `M2_SERVICE_ACCOUNT_ID`). */
const SYNTH_M2_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-00000000a2c2';

/** Contexte du compte de service de M2 (demandes à M6, lecture de M3). */
export function m2ServiceContext(accountId: string, correlation = 'm2'): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: ['svc_m2_safety'],
      permissions: new Set([
        'm6.submission.request',
        'm6.submission.read',
        'm3.period_summary.read',
        'core.deadline.read',
        'core.task.create',
      ]),
    },
    locale: 'fr',
    correlationId: `svc:${correlation}:${Date.now().toString(36)}`,
  };
}

/** Services des autres modules résolus à l'initialisation (jetons de M3 et M6). */
interface LateServices {
  m6?: SubmissionService;
  m3?: PeriodSummaryService;
  /** Relecture IA (IA-01 L7, `AiReviewModule`, monté avec le pipeline de l'assistant). */
  aiReview?: AiReviewGatePort;
  /** Dépôt documentaire de M0 (document d'une version, lecture contrôlée). */
  documents?: DocumentRepository;
  /** MedDRA de M1 (version active, service public en processus). */
  meddra?: MeddraService;
}

const LATE = 'biovigil:m2:mount:LateServices';

/** Branche les services tardifs et déclare les règles de signature de M2. */
class M2MountInit implements OnModuleInit {
  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(LATE) private readonly late: LateServices,
  ) {}

  onModuleInit(): void {
    const get = <T>(token: string): T | undefined => {
      try {
        return this.moduleRef.get<T>(token, { strict: false });
      } catch {
        return undefined;
      }
    };
    this.late.m6 = get<SubmissionService>(M6_TOKENS.submissions);
    this.late.m3 = get<PeriodSummaryService>(M3_TOKENS.periodSummary);
    this.late.aiReview = get<AiReviewGatePort>(AI_REVIEW_SERVICE);
    this.late.documents = get<DocumentRepository>(DOCUMENT_REPOSITORY);
    this.late.meddra = get<MeddraService>(M1_MEDDRA_TOKENS.meddra);
    const esign = get<{ rules?: SigningRuleRegistry }>(CORE_SERVICE_TOKENS.esign);
    for (const r of M2_SIGNING_RULES) {
      if (esign?.rules && !esign.rules.snapshotRule(r.entityModule, r.entityType, r.meaning)) {
        esign.rules.registerSnapshotRule(r);
      }
    }
  }
}

/** Port M6 en processus (compte de service de M2). */
function m6Port(late: LateServices, accountId: string): M6SubmissionPort {
  return {
    async request(body) {
      if (!late.m6) fail('INVALID_STATE', 'm6_not_connected');
      const out = await late.m6.request(m2ServiceContext(accountId, 'm6'), body);
      return {
        submissionId: out.body.submission.id as UUID,
        replayed: out.body.replayed,
        deliveryMode: out.body.deliveryMode,
      };
    },
  };
}

/** Port M3 en processus (compte de service de M2). */
function m3Port(late: LateServices, accountId: string): M3LiteraturePort {
  return {
    async periodSummary(query) {
      if (!late.m3) fail('INVALID_STATE', 'm3_unavailable');
      return (await late.m3.get(m2ServiceContext(accountId, 'm3'), query)) as never;
    },
  };
}

/**
 * Port de la relecture IA en processus. `AiReviewModule` est monté avec M2 dès que la plateforme
 * et la base le sont ; s'il est absent, aucun brouillon de l'assistant n'a pu être créé par cette
 * API : ni barrière ni mention.
 */
function aiReviewPort(late: LateServices): AiReviewGatePort {
  return {
    assertReadyForReview: async (ctx, reportId) =>
      late.aiReview?.assertReadyForReview(ctx, reportId),
    signatureDisclosure: async (reportId) =>
      (await late.aiReview?.signatureDisclosure(reportId)) ?? null,
  };
}

/**
 * Document M0 d'une version par le dépôt documentaire de M0 (service public, lecture contrôlée
 * comme celle du document ; même principe que le port documentaire de M6). Version inconnue :
 * `undefined` ; un refus d'accès est propagé.
 */
export function documentVersionPort(late: Pick<LateServices, 'documents'>): DocumentVersionPort {
  return {
    async documentOf(ctx, versionId) {
      if (!late.documents) return undefined;
      try {
        const { document } = await late.documents.requireVersion(versionId);
        if (ctx.actor.kind === 'user') await late.documents.assertRead(ctx, document);
        return document.id as UUID;
      } catch (error) {
        if (isBiovigilError(error) && error.code === 'NOT_FOUND') return undefined;
        throw error;
      }
    },
  };
}

/**
 * Version MedDRA active de M1 (service public en processus) : lue à chaque compilation, elle
 * survit au redémarrage de l'API (l'état tenu par l'événement d'activation, lui, est perdu).
 * Aucune version active (`INVALID_STATE`) ou M1 non monté : `undefined`.
 */
export function activeMeddraVersionPort(late: Pick<LateServices, 'meddra'>) {
  return async (): Promise<string | undefined> => {
    if (!late.meddra) return undefined;
    try {
      return await late.meddra.activeVersion();
    } catch (error) {
      if (isBiovigilError(error) && error.code === 'INVALID_STATE') return undefined;
      throw error;
    }
  };
}

type Scoped<T> = T & { forModule(m: ModuleCode): T };

/** Module Nest de montage de M2. */
@Module({})
export class M2MountModule {
  static forRoot(input: {
    store: PrismaM2Store;
    db: PrismaClient;
    env: Record<string, string | undefined>;
    serviceAccountId: string;
  }): DynamicModule {
    const late: LateServices = {};
    const m1BaseUrl = input.env['M2_M1_BASE_URL'];
    const token = input.env['M2_SERVICE_TOKEN'];
    const m2 = M2SafetyModule.forRoot({
      store: input.store,
      deps: {
        ...(m1BaseUrl
          ? {
              m1: new HttpM1AggregateClient({
                baseUrl: m1BaseUrl,
                headers: () =>
                  token ? { authorization: `Bearer ${token}` } : ({} as Record<string, string>),
              }),
            }
          : {}),
        m3: m3Port(late, input.serviceAccountId),
        m6: m6Port(late, input.serviceAccountId),
        aiReview: aiReviewPort(late),
        documentVersions: documentVersionPort(late),
        activeMeddraVersion: activeMeddraVersionPort(late),
        // Filtre de la veille étrangère : noms FR et EN des substances (entité commune de M0).
        ingredients: {
          list: async () =>
            (
              await input.db.substance.findMany({
                where: { deletedAt: null },
                select: { id: true, innFr: true, innEn: true },
              })
            ).map((s) => ({ substanceId: s.id, names: [s.innFr, s.innEn] })),
        },
      },
      platform: {
        inject: [
          CORE_SERVICE_TOKENS.clock,
          CORE_SERVICE_TOKENS.transactions,
          CORE_SERVICE_TOKENS.audit,
          CORE_SERVICE_TOKENS.events,
          CORE_SERVICE_TOKENS.authz,
          CORE_SERVICE_TOKENS.esign,
          CORE_SERVICE_TOKENS.deadlines,
          CORE_SERVICE_TOKENS.tasks,
          CORE_SERVICE_TOKENS.storage,
          CORE_SERVICE_TOKENS.documents,
          CORE_SERVICE_TOKENS.settings,
          { token: CORE_SERVICE_TOKENS.searchRecords, optional: true },
          { token: CORE_SERVICE_TOKENS.exports, optional: true },
        ],
        useFactory: ((
          clock: Clock,
          transactions: M2Platform['transactions'],
          audit: AuditService,
          events: Scoped<EventBus>,
          authz: AuthzService,
          esign: EsignService,
          deadlines: Scoped<DeadlineService>,
          tasks: TaskService,
          storage: ObjectStore,
          documents: DocumentService,
          settings: SettingsService,
          searchRecords: SearchRecordService | undefined,
          exports: ExportService | undefined,
        ): M2Platform => ({
          clock,
          transactions,
          audit,
          events: events.forModule('m2'),
          authz,
          esign,
          deadlines: withDay0Evidence(deadlines.forModule('m2')),
          tasks,
          storage,
          documents,
          settings,
          ...(searchRecords ? { searchRecords } : {}),
          ...(exports ? { exports } : {}),
        })) as never,
      },
    });
    return {
      module: M2MountModule,
      imports: [m2],
      providers: [{ provide: LATE, useValue: late }, M2MountInit],
    };
  }
}

/** Fabrique du registre des modules métier. */
export const m2Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M2 non monté : services de plateforme absents');
    return undefined;
  }
  if (!ctx.env['M2_M1_BASE_URL']) {
    ctx.warn('M2 : API agrégée de M1 non servie (M2_M1_BASE_URL absent) ; compilation refusée.');
  }
  return {
    manifest: M2_MANIFEST,
    routes: M2_ROUTES,
    nestModule: withAggregates(
      M2MountModule.forRoot({
        store: new PrismaM2Store(ctx.db),
        db: ctx.db,
        env: ctx.env,
        serviceAccountId: ctx.env['M2_SERVICE_ACCOUNT_ID'] ?? SYNTH_M2_SERVICE_ACCOUNT,
      }),
      aggregateNestModule({ module: 'm2', db: ctx.db, readers: M2_AGGREGATE_READERS }),
    ),
  };
};
