/**
 * Montage de M5 (veille réglementaire et homologations) dans l'API réelle : services du socle par
 * les jetons globaux (décision 2026-11-29b, `PlatformTokensModule`), dépôt PostgreSQL des tables
 * `m5_*` (`createPrismaM5Store`), contrôleurs `/api/v1/m5` (catalogue `M5_ROUTES`), règles de
 * signature des instantanés de M5 déclarées à `@biovigil/esign`.
 *
 * Services du socle facultatifs (signatures, tâches, documents, référentiels) : s'ils ne sont pas
 * montés par la coquille, l'appel qui en dépend échoue (`INVALID_STATE`) ; le reste de M5 reste
 * servi. Files avec le travailleur (demande `2026-11-29-m5-files-api.md`, acceptée) : pilote
 * BullMQ `createQueueDriver` de `@biovigil/events` sur `REDIS_URL` ; l'API alimente
 * `m5-ingestion` (`POST /sources/:code/run` et `/upload`) et consomme `m5-api` (commandes du
 * travailleur validées par `m5ApiCommandSchema`, contexte système). Sans Redis : exécutions
 * refusées (`INVALID_STATE`) et avertissement de montage dégradé.
 *
 * Variables : `M5_BIOMED_ORGANIZATION_ID` (défaut : organisation Biomed du jeu synthétique),
 * `M5_LEGACY_DIR` (fichiers antérieurs de Biomed ; défaut `packages/db/seed/m5/legacy`, vide),
 * `M5_API_CONSUMER=off` (consommateur de `m5-api` arrêté), `M5_QUEUE_PREFIX` (défaut `biovigil`,
 * même valeur que le travailleur).
 *
 * @packageDocumentation
 */
import {
  Inject,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { auditSystemContext } from '@biovigil/audit';
import { connectionFromUrl, createQueueDriver, type QueueDriver } from '@biovigil/events';
import { ModuleRef } from '@nestjs/core';
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EsignService,
  type EventBus,
  type ModuleCode,
  type ObjectStore,
  type PiiCrypto,
  type ReferentialService,
  type SearchRecordService,
  type SettingsService,
  type TaskService,
  type UUID,
} from '@biovigil/contracts';
import { M5_ROUTES, m5ApiCommandSchema } from '@biovigil/contracts/m5';
import type { SigningRuleRegistry } from '@biovigil/esign';
import { M5_API_MANIFEST } from '../m5-regwatch/common/manifest.js';
import type { M5Platform, M5TransactionRunner } from '../m5-regwatch/common/platform.js';
import { M5_SIGNING_RULES } from '../m5-regwatch/common/signing-rules.js';
import { M5RegwatchModule } from '../m5-regwatch/m5-regwatch.module.js';
import { createPrismaM5Store } from '../m5-regwatch/store/store.js';
import { M5_SERVICES } from '../m5-regwatch/m5-regwatch.controllers.js';
import type { M5Services } from '../m5-regwatch/services.js';
import {
  M5_API_QUEUE,
  QueueIngestionDispatcher,
  handleM5Command,
  m5QueueName,
  type M5ApiCommand,
} from '../m5-regwatch/sources/api-queue.js';
import { FsLegacyFileSource, LEGACY_ROOT } from '../m5-regwatch/import/legacy-files.js';
import type { BusinessModuleFactory } from './index.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import { M5_AGGREGATE_READERS } from '../m5-regwatch/aggregate/readers.js';

/** Organisation Biomed du jeu synthétique (`seed/synthetic`). */
const SYNTH_BIOMED_ORG = '019acb00-0000-7000-8000-000000000101';

/** Service du socle absent : chaque appel échoue (aucun montage partiel silencieux). */
function unavailable<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: (_t, prop) =>
      prop === 'then'
        ? undefined
        : () => {
            throw new BiovigilError('INVALID_STATE', 'm5.errors.platform_service_unavailable', {
              service: name,
            });
          },
  });
}

const QUEUES = 'biovigil:m5:mount:Queues';

/** Files de M5 dans l'API (absentes sans Redis). */
interface M5MountQueues {
  driver?: QueueDriver;
  prefix: string;
  consumer: boolean;
  dispatcher?: QueueIngestionDispatcher;
}

/** Contexte système des commandes du travailleur. */
export const m5SystemContext = () => auditSystemContext('m5-api');

/** Déclare les règles de signature des instantanés de M5 et consomme la file `m5-api`. */
class M5MountInit implements OnModuleInit, OnModuleDestroy {
  private worker?: { close(): Promise<void> };

  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(QUEUES) private readonly queues: M5MountQueues,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queues.dispatcher?.close();
  }

  onModuleInit(): void {
    const { driver, consumer, prefix } = this.queues;
    if (driver && consumer) {
      const services = this.moduleRef.get<M5Services>(M5_SERVICES, { strict: false });
      this.worker = driver.worker<unknown>(
        m5QueueName(prefix, M5_API_QUEUE),
        async (raw) => {
          // Contrat partagé : une commande mal formée échoue (réessais puis file d'échec).
          const command = m5ApiCommandSchema.parse(raw) as M5ApiCommand;
          await handleM5Command(services, m5SystemContext, command);
        },
        {
          onError: (e) =>
            process.stderr.write(
              `[m5] commande m5-api en échec : ${e instanceof Error ? e.message.slice(0, 200) : 'erreur'}\n`,
            ),
        },
      );
    }
    let esign: { rules?: SigningRuleRegistry } | undefined;
    try {
      esign = this.moduleRef.get(CORE_SERVICE_TOKENS.esign, { strict: false });
    } catch {
      esign = undefined;
    }
    for (const rule of M5_SIGNING_RULES) {
      if (
        esign?.rules &&
        !esign.rules.snapshotRule(rule.entityModule, rule.entityType, rule.meaning)
      ) {
        esign.rules.registerSnapshotRule(rule);
      }
    }
  }
}

const opt = (token: string) => ({ token, optional: true });

/** Module Nest de montage de M5. */
@Module({})
export class M5MountModule {
  static forRoot(input: {
    db: unknown;
    biomedOrganizationId: string;
    legacyDir?: string;
    queues?: { driver: QueueDriver; prefix: string; consumer: boolean };
  }): DynamicModule {
    const queues: M5MountQueues = {
      prefix: input.queues?.prefix ?? 'biovigil',
      consumer: input.queues?.consumer ?? false,
      ...(input.queues
        ? {
            driver: input.queues.driver,
            dispatcher: new QueueIngestionDispatcher({
              driver: input.queues.driver,
              prefix: input.queues.prefix,
            }),
          }
        : {}),
    };
    const m5 = M5RegwatchModule.forRoot({
      deps: {
        legacyFiles: new FsLegacyFileSource(input.legacyDir ?? LEGACY_ROOT),
        ...(queues.dispatcher ? { dispatcher: queues.dispatcher } : {}),
      },
      store: createPrismaM5Store(input.db),
      options: { biomedOrganizationId: input.biomedOrganizationId as UUID },
      platform: {
        inject: [
          CORE_SERVICE_TOKENS.clock,
          CORE_SERVICE_TOKENS.transactions,
          CORE_SERVICE_TOKENS.audit,
          CORE_SERVICE_TOKENS.events,
          CORE_SERVICE_TOKENS.authz,
          CORE_SERVICE_TOKENS.deadlines,
          CORE_SERVICE_TOKENS.storage,
          CORE_SERVICE_TOKENS.settings,
          CORE_SERVICE_TOKENS.pii,
          CORE_SERVICE_TOKENS.searchRecords,
          opt(CORE_SERVICE_TOKENS.esign),
          opt(CORE_SERVICE_TOKENS.tasks),
          opt(CORE_SERVICE_TOKENS.documents),
          opt(CORE_SERVICE_TOKENS.referentials),
        ] as never,
        useFactory: ((
          clock: Clock,
          transactions: M5TransactionRunner,
          audit: AuditService,
          events: EventBus & { forModule(m: ModuleCode): EventBus },
          authz: AuthzService,
          deadlines: { forModule(m: ModuleCode): DeadlineService },
          storage: ObjectStore,
          settings: SettingsService,
          pii: PiiCrypto,
          searchRecords: SearchRecordService,
          esign?: EsignService,
          tasks?: TaskService,
          documents?: DocumentService,
          referentials?: ReferentialService,
        ): M5Platform => ({
          clock,
          transactions,
          audit,
          events: events.forModule('m5'),
          authz,
          deadlines: deadlines.forModule('m5'),
          storage,
          settings,
          pii,
          searchRecords,
          esign: esign ?? unavailable<EsignService>('esign'),
          tasks: tasks ?? unavailable<TaskService>('tasks'),
          documents: documents ?? unavailable<DocumentService>('documents'),
          referentials: referentials ?? unavailable<ReferentialService>('referentials'),
        })) as never,
      },
    });
    return {
      module: M5MountModule,
      imports: [m5],
      providers: [{ provide: QUEUES, useValue: queues }, M5MountInit],
    };
  }
}

/** Fabrique de M5 pour le registre des modules métier. */
export const m5Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M5 non monté : services de plateforme absents ; manifeste enregistré');
    return { manifest: M5_API_MANIFEST };
  }
  const redisUrl = ctx.config?.REDIS_URL ?? ctx.env.REDIS_URL;
  if (!redisUrl) {
    ctx.warn(
      'M5 : REDIS_URL absent ; files m5-api et m5-ingestion indisponibles (exécutions refusées)',
    );
  }
  return {
    manifest: M5_API_MANIFEST,
    routes: M5_ROUTES,
    nestModule: withAggregates(
      M5MountModule.forRoot({
        db: ctx.db,
        biomedOrganizationId: ctx.env.M5_BIOMED_ORGANIZATION_ID ?? SYNTH_BIOMED_ORG,
        ...(ctx.env.M5_LEGACY_DIR ? { legacyDir: ctx.env.M5_LEGACY_DIR } : {}),
        ...(redisUrl
          ? {
              queues: {
                driver: createQueueDriver(connectionFromUrl(redisUrl)),
                prefix: ctx.env.M5_QUEUE_PREFIX ?? 'biovigil',
                consumer: ctx.env.M5_API_CONSUMER !== 'off' && ctx.env.NODE_ENV !== 'test',
              },
            }
          : {}),
      }),
      aggregateNestModule({ module: 'm5', db: ctx.db, readers: M5_AGGREGATE_READERS }),
    ),
  };
};
