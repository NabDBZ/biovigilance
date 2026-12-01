/**
 * Montage de M3 (veille bibliographique) dans l'API réelle : services du socle par les jetons
 * globaux (décision 2026-11-29b, dont `SearchRecordService` de DC-M3-03), dépôt PostgreSQL
 * (`PrismaM3Store`), transactions Prisma, documents `TPL-M3-*` publiés dans le dépôt documentaire
 * de M0 (contenu généré, sans PII), filigrane réel des textes intégraux (`pdf-lib`), règles de
 * signature des instantanés de M3, abonnements `M3_SUBSCRIPTIONS` sur le bus (consommateurs
 * hébergés par l'API) et **processeur de la passe quotidienne** : le travailleur déclare la tâche
 * répétée (`apps/worker/src/modules/m3.ts`, 02 h HE) dans la file BullMQ `m3-literature`, l'API la
 * consomme (le code de M3 vit dans `apps/api`, même principe que M6).
 *
 * Variables (aucune obligatoire) :
 * - `M3_SERVICE_ACCOUNT_ID` : compte de service des traitements de fond (défaut : compte
 *   synthétique `svc_m3_literature`) ;
 * - `M3_M1_BASE_URL` + `M3_M1_SERVICE_TOKEN` : API publique de M1 par HTTP (DC-M3-01/02) ; sans
 *   elles, M1 est appelé en processus s'il est monté, sinon la file de réessai garde les cas ;
 * - `M3_PUBMED_ENABLED`, `M3_PUBMED_EMAIL`, `M3_PUBMED_API_KEY` : connecteur PubMed (désactivé par
 *   défaut : aucun appel réseau) ;
 * - `M3_DOCUMENT_CLASSIFICATION_CODE` (défaut `PV-M3-LITERATURE`) ;
 * - `M3_DAILY_CONSUMER=off` : processeur de la passe quotidienne arrêté (tests de la coquille) ;
 *   `M3_DAILY_QUEUE_NAME` : nom de la file (défaut `m3-literature`, comme le travailleur).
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
import { ModuleRef } from '@nestjs/core';
import type { PrismaClient } from '@prisma/client';
import {
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type DocumentService,
  type EsignService,
  type JsonValue,
  type ObjectStore,
  type PiiCrypto,
  type RequestContext,
  type SearchRecordService,
  type SettingsService,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { M3_PERMISSION_CODES, M3_ROUTES } from '@biovigil/contracts/m3';
import type { PrismaDeadlineService } from '@biovigil/deadlines';
import type { SigningRuleRegistry } from '@biovigil/esign';
import { connectionFromUrl, type PrismaEventBus } from '@biovigil/events';
import { Worker } from 'bullmq';
import { HttpM3M1Port } from '../m3-literature/adapters/m1/http.js';
import { M1UnavailableError, type M3M1Port } from '../m3-literature/adapters/m1/m1.port.js';
import { M3_APP_MANIFEST } from '../m3-literature/common/manifest.js';
import type {
  M3DocumentPort,
  M3Platform,
  M3TransactionRunner,
} from '../m3-literature/common/platform.js';
import { M3_SIGNING_RULES } from '../m3-literature/common/signing-rules.js';
import { M3_TOKENS } from '../m3-literature/common/tokens.js';
import { createPubmedConnector } from '../m3-literature/connectors/pubmed/eutils.js';
import { PdfLibWatermarker } from '../m3-literature/copies/watermark.js';
import { registerM3Subscriptions } from '../m3-literature/events/subscriptions.js';
import { M3LiteratureModule } from '../m3-literature/m3-literature.module.js';
import type { M3Services } from '../m3-literature/services.js';
import { PrismaM3Store } from '../m3-literature/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';
import { aggregateNestModule, withAggregates } from '../m8-stats/aggregate-host/host.js';
import { M3_AGGREGATE_READERS } from '../m3-literature/aggregate/readers.js';

/** Compte de service synthétique de M3 (traitements de fond). */
export const SYNTH_M3_SERVICE_ACCOUNT = '019acb00-0000-7000-9000-00000000a3c3';
/** File BullMQ de la passe quotidienne (même nom que `M3_QUEUE` du travailleur). */
export const M3_DAILY_QUEUE = 'm3-literature';

/** Permissions du compte de service de M3 (ses traitements de fond seulement). */
const M3_SERVICE_PERMISSIONS = [
  ...M3_PERMISSION_CODES,
  'core.deadline.read',
  'core.task.create',
  'm1.case.create_from_literature',
  'm1.literature_case.search',
];

/** Contexte du compte de service de M3 (passe quotidienne, abonnements, appels à M1). */
export function m3ServiceContext(accountId: string, correlation = 'm3'): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: ['svc_m3_literature'],
      permissions: new Set(M3_SERVICE_PERMISSIONS),
    },
    locale: 'fr',
    correlationId: `svc:${correlation}:${Date.now().toString(36)}`,
  };
}

/** Transactions Prisma ; une transaction ouverte (`ctx.tx`) est réutilisée. */
export function prismaM3Transactions(db: PrismaClient): M3TransactionRunner {
  return {
    run: (ctx, fn) => {
      const open = (ctx as Partial<TxRequestContext>).tx;
      if (open) return fn(ctx as TxRequestContext);
      return db.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }), {
        timeout: 60_000,
        maxWait: 10_000,
      });
    },
  };
}

/** Contenu fusionné → document TipTap (titre, puis une ligne par champ, sans PII). */
function tiptapOf(title: string, content: Record<string, JsonValue>): JsonValue {
  const text = (t: string) => ({ type: 'text', text: t.length > 0 ? t : '—' });
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [text(title)] },
      ...Object.entries(content).map(([k, v]) => ({
        type: 'paragraph',
        content: [text(`${k} : ${typeof v === 'string' ? v : JSON.stringify(v)}`)],
      })),
    ],
  };
}

/** Publication des documents `TPL-M3-*` dans le dépôt documentaire de M0. */
function documentPort(late: LateServices, classificationCode: string): M3DocumentPort {
  return {
    async publish(tctx, input) {
      if (!late.documents) throw new Error('m3: dépôt documentaire de M0 non monté');
      const doc = await late.documents.create(tctx, {
        type: 'report',
        title: `${input.title} — ${input.template}`,
        module: 'm3',
        language: input.language,
        confidentiality: 'confidential',
        classificationCode,
        links: [{ entity: input.entity, role: 'reference' }],
        source: { kind: 'generated', tiptapJson: tiptapOf(input.title, input.content) },
      });
      return { documentId: doc.id, versionId: doc.currentVersion.id };
    },
  };
}

/** Port M1 : HTTP si configuré, sinon en processus (M1-38), sinon indisponible (file de réessai). */
function m1Port(late: LateServices, env: Record<string, string | undefined>): M3M1Port {
  const base = env.M3_M1_BASE_URL;
  const token = env.M3_M1_SERVICE_TOKEN;
  if (base && token) {
    return new HttpM3M1Port({
      baseUrl: base.replace(/\/$/, ''),
      fetch: (url, init) => fetch(url, init),
      authHeaders: async () => ({ authorization: `Bearer ${token}` }),
    });
  }
  return {
    async createCaseFromLiterature(ctx, body) {
      if (!late.m1) throw new M1UnavailableError('m1.not_mounted');
      return late.m1.createCaseFromLiterature(ctx, body);
    },
    async searchCases(ctx, query) {
      if (!late.m1) throw new M1UnavailableError('m1.not_mounted');
      return late.m1.searchCases(ctx, query);
    },
  };
}

/** Services résolus à l'initialisation (jetons globaux, M1 en processus). */
interface LateServices {
  documents?: DocumentService;
  m1?: M3M1Port;
}

/** Jeton du port M1 en processus, publié par le montage de M1 quand il existe. */
export const M1_LITERATURE_PORT_TOKEN = 'biovigil:m1:LiteraturePort';

const LATE = 'biovigil:m3:mount:LateServices';
const OPTIONS = 'biovigil:m3:mount:Options';

interface MountOptions {
  accountId: string;
  redisUrl?: string;
  dailyConsumer: boolean;
  queueName: string;
}

/** Branche les services tardifs, les règles de signature, les abonnements et la passe quotidienne. */
class M3MountInit implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker;

  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(LATE) private readonly late: LateServices,
    @Inject(OPTIONS) private readonly options: MountOptions,
    @Inject(CORE_SERVICE_TOKENS.events) private readonly events: PrismaEventBus,
    @Inject(M3_TOKENS.services) private readonly services: M3Services,
    @Inject(M3_TOKENS.platform) private readonly platform: M3Platform,
  ) {}

  onModuleInit(): void {
    const get = <T>(token: string): T | undefined => {
      try {
        return this.moduleRef.get<T>(token, { strict: false });
      } catch {
        return undefined;
      }
    };
    this.late.documents = get<DocumentService>(CORE_SERVICE_TOKENS.documents);
    this.late.m1 = get<M3M1Port>(M1_LITERATURE_PORT_TOKEN);
    const esign = get<{ rules?: SigningRuleRegistry }>(CORE_SERVICE_TOKENS.esign);
    for (const rule of M3_SIGNING_RULES) {
      if (
        esign?.rules &&
        !esign.rules.snapshotRule(rule.entityModule, rule.entityType, rule.meaning)
      ) {
        esign.rules.registerSnapshotRule(rule);
      }
    }
    registerM3Subscriptions(this.events.forModule('m3'), this.services, this.platform);
    if (this.options.redisUrl && this.options.dailyConsumer) {
      const daily = this.services.daily;
      this.worker = new Worker(
        this.options.queueName,
        async (job) => {
          const data = job.data as { runDate?: string };
          const runDate =
            data.runDate ??
            new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
          return daily.daily(runDate as never);
        },
        { connection: connectionFromUrl(this.options.redisUrl), concurrency: 1 },
      );
      this.worker.on('error', () => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}

/** Module Nest de montage de M3. */
@Module({})
export class M3MountModule {
  static forRoot(input: {
    db: PrismaClient;
    env: Record<string, string | undefined>;
    accountId: string;
    redisUrl?: string;
  }): DynamicModule {
    const { db, env } = input;
    const late: LateServices = {};
    const T = CORE_SERVICE_TOKENS;
    const m3 = M3LiteratureModule.forRoot({
      systemContext: () => m3ServiceContext(input.accountId, 'system'),
      store: new PrismaM3Store(db),
      platform: {
        inject: [
          T.clock,
          T.audit,
          T.events,
          T.authz,
          T.esign,
          T.tasks,
          T.deadlines,
          T.searchRecords,
          T.storage,
          T.pii,
          T.settings,
        ],
        useFactory: ((
          clock: Clock,
          audit: AuditService,
          events: PrismaEventBus,
          authz: AuthzService,
          esign: EsignService,
          tasks: TaskService,
          deadlines: PrismaDeadlineService,
          searchRecords: SearchRecordService,
          storage: ObjectStore,
          pii: PiiCrypto,
          settings: SettingsService,
        ): M3Platform => ({
          clock,
          transactions: prismaM3Transactions(db),
          audit,
          events: events.forModule('m3'),
          authz,
          esign,
          tasks,
          deadlines: deadlines.forModule('m3'),
          searchRecords,
          storage,
          pii,
          settings,
          m1: m1Port(late, env),
          pubmed: createPubmedConnector(env, {
            fetch: (url, init) => fetch(url, init),
            now: () => Date.now(),
            sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          }),
          documents: documentPort(late, env.M3_DOCUMENT_CLASSIFICATION_CODE ?? 'PV-M3-LITERATURE'),
          watermarker: new PdfLibWatermarker(),
        })) as never,
      },
    });
    return {
      module: M3MountModule,
      imports: [m3],
      providers: [
        { provide: LATE, useValue: late },
        {
          provide: OPTIONS,
          useValue: {
            accountId: input.accountId,
            ...(input.redisUrl ? { redisUrl: input.redisUrl } : {}),
            dailyConsumer: env.M3_DAILY_CONSUMER !== 'off',
            queueName: env.M3_DAILY_QUEUE_NAME ?? M3_DAILY_QUEUE,
          } satisfies MountOptions,
        },
        M3MountInit,
      ],
    };
  }
}

/** Fabrique du module M3. */
export const m3Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M3 non monté : services de plateforme absents');
    return undefined;
  }
  return {
    manifest: M3_APP_MANIFEST,
    routes: M3_ROUTES,
    nestModule: withAggregates(
      M3MountModule.forRoot({
        db: ctx.db,
        env: ctx.env,
        accountId: ctx.env.M3_SERVICE_ACCOUNT_ID ?? SYNTH_M3_SERVICE_ACCOUNT,
        ...(ctx.config.REDIS_URL ? { redisUrl: ctx.config.REDIS_URL } : {}),
      }),
      aggregateNestModule({ module: 'm3', db: ctx.db, readers: M3_AGGREGATE_READERS }),
    ),
  };
};
