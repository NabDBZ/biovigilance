/**
 * Module racine de l'API et fabrique de l'application (NestJS 11 + Fastify).
 *
 * Chaque module BioVigil s'enregistre par son manifeste (validé au démarrage) et, le cas échéant,
 * son module Nest (`apps/api/src/m<n>-…`).
 *
 * @packageDocumentation
 */
import 'reflect-metadata';
import { Module, type DynamicModule, type LogLevel, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import fastifyMultipart from '@fastify/multipart';
import type { ApiRouteDef, AuthzService, BiovigilModuleManifest } from '@biovigil/contracts';
import { m0Api } from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { auditApiModule } from './m0-core/audit/index.js';
import {
  CoreModule,
  corsOrigins,
  type ApiConfig,
  type CoreModuleOptions,
} from './m0-core/core.module/index.js';
import { ApiFilesModule } from './m0-core/files/index.js';
import { ManifestRegistry } from './m0-core/manifest-loader/index.js';
import type { PlatformServices } from './m0-core/platform/index.js';
import {
  TEMPLATE_CATALOGUE_ROUTES,
  ApiDocumentsModule,
  createDocumentsServices,
  type DocumentsOptions,
} from './m0-core/documents/index.js';
import { createDatabaseAuthz } from './m0-core/roles/index.js';
import {
  ESIGN_ROUTES,
  EsignApiModule,
  lateSignatureRecords,
  type EsignApiModuleOptions,
} from './m0-core/esign/index.js';
import { PrismaDesignationResolver } from '@biovigil/identity/authz';
import { REFERENTIAL_ROUTES, ReferentialsModule } from './m0-core/referentials/index.js';
import { TASK_ROUTES, TasksModule, type TasksModuleOptions } from './m0-core/tasks/index.js';
import { createDeadlinesServices, deadlinesModules } from './m0-core/deadlines/index.js';
import { ConfigApiModule, PrismaSettingsService } from './m0-core/config/index.js';
import { AccessReportModule } from './m0-core/access-report/index.js';
import { SearchApiModule } from './m0-core/search/index.js';
import { apiLogger } from './m0-core/health/index.js';
import { QaIndicatorsModule } from './m0-core/qa-indicators/index.js';
import { INSPECTION_EXTRA_ROUTES, InspectionApiModule } from './m0-core/inspection/index.js';
import { RETENTION_EXTRA_ROUTES, RetentionApiModule } from './m0-core/retention/index.js';
import { CommentsApiModule } from './m0-core/comments/index.js';
import {
  IMPORT_EXTRA_ROUTES,
  ImportsApiModule,
  type ImportAdapters,
} from './m0-core/imports/index.js';
import { applySecurityHardening, type HardeningOptions } from './m0-core/security/index.js';
import { PrivacyNoticeModule, type PrivacyMonitor } from './m0-core/platform/privacy-security.js';
import { PlatformTokensModule } from './m0-core/core.module/platform-tokens.js';
import { PrismaSearchRecordService } from './m0-core/search-records/index.js';
import { ESIGN_SERVICE } from './m0-core/esign/tokens.js';
import { DOCUMENT_SERVICE } from './m0-core/documents/tokens.js';
import { AiDraftingModule } from './ai/drafting/index.js';
import { AiSourcesModule } from './ai/sources/index.js';

/** Module BioVigil enregistré dans l'API. */
export interface ApiModuleRegistration {
  manifest: BiovigilModuleManifest;
  /** Module Nest du module (contrôleurs, services). */
  nestModule?: Type | DynamicModule;
  /** Routes déclarées (OpenAPI). */
  routes?: readonly ApiRouteDef[];
}

/** Options de l'application. */
export interface ApiAppOptions {
  config: ApiConfig;
  modules?: readonly ApiModuleRegistration[];
  /** Autorisation de remplacement (tests). */
  authz?: AuthzService;
  /** Modules Nest supplémentaires (ex. `CoreTestingModule`). */
  imports?: (Type | DynamicModule)[];
  /** Client Prisma : RBAC en base (lot M0-13). */
  db?: CoreModuleOptions['db'];
  /** Services transverses (audit, bus, paramètres). */
  services?: CoreModuleOptions['services'];
  /** Horloge (tests). */
  now?: () => Date;
  /** Authentification OIDC (fournisseur d'identité, sessions). */
  auth?: CoreModuleOptions['auth'];
  /**
   * Services transverses réels (audit PostgreSQL, bus à outbox, stockage WORM), construits avec
   * l'autorisation sur la base (exige `db`). Ils fournissent `services.audit` et
   * `services.events` (sauf remplacement explicite) et montent les endpoints de l'audit et des
   * fichiers sous `/api/v1/m0`.
   */
  platform?: (deps: { authz: AuthzService }) => PlatformServices;
  /** Options du dépôt documentaire (échéances, champs fusionnés, signatures, rendu PDF/A). */
  documents?: DocumentsOptions;
  /**
   * Signatures électroniques (M0-25 ; exige `platform`) : réauthentification OIDC, règles. Le
   * service est relié au cycle de vie documentaire (`assertCanSign`, `onSignatureApplied`) et
   * sert au dépôt pour lire et invalider les signatures.
   */
  esign?: Omit<EsignApiModuleOptions, 'db'>;
  /**
   * Référentiels (M0-42 : produits, présentations, partenaires, personnes, désignations, jours
   * fériés, autorisations de communication hors Québec). Exige `db`, l'audit et le bus.
   */
  referentials?: boolean;
  /** Tâches (M0-46 : files, « À faire aujourd'hui », création). Exige `db`, l'audit et le bus. */
  tasks?: boolean | TasksModuleOptions;
  /**
   * Échéances (M0-45, `@biovigil/deadlines/nest`) : service réel (exige `platform`), utilisé aussi
   * par le cycle de vie documentaire (`CORE_SIGNATURE_STEP`) sauf `documents.deadlines` explicite.
   */
  deadlines?: boolean;
  /** Notifications (M0-47, `@biovigil/notifications/nest`, exige `platform`). */
  notifications?: boolean;
  /**
   * Paramètres et flags réels (M0-50, `PrismaSettingsService`) : par défaut montés avec
   * `platform` et `db`, sauf `services.settings` explicite ; `false` pour ne pas les monter.
   */
  settings?: boolean;
  /**
   * Recherche unifiée (M0-41, `@biovigil/search`) : montée par défaut avec `platform` et `db` ;
   * `false` pour ne pas la monter.
   */
  search?: boolean;
  /** Surveillance des signaux Loi 25 (liée au bus et aux notifications). */
  privacy?: PrivacyMonitor;
  /** Durcissement HTTP : en-têtes, CSRF, limites de débit (`applySecurityHardening`). */
  hardening?: HardeningOptions;
  /** Adaptateurs de l'import (antivirus, extraction, OCR, MSG) ; doublures par défaut. */
  importAdapters?: ImportAdapters;
}

/** Module racine. */
@Module({})
export class AppModule {
  static forRoot(options: ApiAppOptions): DynamicModule {
    const modules = options.modules ?? [];
    const manifests = modules.map((m) => m.manifest);
    let databaseAuthz: ReturnType<typeof createDatabaseAuthz> | undefined;
    let platform: PlatformServices | undefined;
    // Paramètres réels (M0-50) : construits d'abord, dépendances fournies en différé.
    const late: { authz?: AuthzService; platform?: PlatformServices } = {};
    const realSettings =
      options.platform && options.db && options.settings !== false && !options.services?.settings
        ? new PrismaSettingsService({
            db: options.db,
            manifests,
            authz: () => late.authz as AuthzService,
            audit: () => (late.platform as PlatformServices).audit,
            events: () => (late.platform as PlatformServices).events,
            ...(options.now ? { now: options.now } : {}),
          })
        : undefined;
    const settingsService = options.services?.settings ?? realSettings;
    if (options.platform) {
      if (!options.db) throw new Error('services de plateforme sans base de données');
      databaseAuthz = createDatabaseAuthz(
        {
          db: options.db,
          ...(settingsService ? { settings: settingsService } : {}),
          ...(options.now ? { now: options.now } : {}),
        },
        new ManifestRegistry(manifests),
      );
      platform = options.platform({ authz: options.authz ?? databaseAuthz });
      late.platform = platform;
      late.authz = options.authz ?? databaseAuthz;
    }
    const deadlineServices =
      platform && options.db && (options.deadlines || options.notifications)
        ? createDeadlinesServices({
            db: options.db,
            platform,
            authz: options.authz ?? (databaseAuthz as AuthzService),
            manifests,
            ...(options.now ? { now: options.now } : {}),
          })
        : undefined;
    options.privacy?.bind({
      ...(platform ? { platform } : {}),
      ...(deadlineServices ? { notifications: deadlineServices.notifications } : {}),
    });
    const deadlineService = options.deadlines ? deadlineServices?.deadlines : undefined;
    const notificationService = options.notifications ? deadlineServices?.notifications : undefined;
    // Signatures : le dépôt lit et invalide les signatures par `EsignService` (lié à la
    // construction du module), plus par l'accès direct provisoire `PrismaSignatureRecords`.
    const esign = platform && options.db && options.esign ? options.esign : undefined;
    const signatures = esign && !options.documents?.signatures ? lateSignatureRecords() : undefined;
    const documentsOptions: DocumentsOptions | undefined =
      signatures || deadlineService
        ? {
            ...options.documents,
            ...(signatures ? { signatures } : {}),
            ...(deadlineService && !options.documents?.deadlines
              ? { deadlines: deadlineService.forModule('m0') }
              : {}),
          }
        : options.documents;
    const documents =
      platform && options.db
        ? createDocumentsServices({
            db: options.db,
            authz: options.authz ?? (databaseAuthz as AuthzService),
            platform,
            ...(options.now ? { now: options.now } : {}),
            ...(documentsOptions ? { options: documentsOptions } : {}),
          })
        : undefined;
    const esignModule =
      esign && options.db && platform
        ? EsignApiModule.forRoot({
            db: options.db,
            designations: new PrismaDesignationResolver(options.db),
            sealer: platform.sealer,
            ...(options.now ? { now: options.now } : {}),
            ...esign,
            onService: (service) => {
              signatures?.bind(service);
              esign.onService?.(service);
            },
          })
        : undefined;
    const services: CoreModuleOptions['services'] = {
      ...(platform ? { audit: platform.audit, events: platform.events } : {}),
      ...(realSettings ? { settings: realSettings } : {}),
      ...options.services,
    };
    const writable = Boolean(options.db && services.audit && services.events);
    const referentials = options.referentials === true && writable;
    const tasks = options.tasks !== undefined && options.tasks !== false && writable;
    const referentialsModule = referentials ? ReferentialsModule.forRoot() : undefined;
    const tasksModule = tasks
      ? TasksModule.forRoot(typeof options.tasks === 'object' ? options.tasks : {})
      : undefined;
    // Jetons globaux du socle pour les modules métier (décision 2026-11-29b).
    const platformTokens =
      platform && options.db
        ? PlatformTokensModule.forRoot({
            db: options.db,
            transactions: platform.transactions,
            ...(platform.pii ? { pii: platform.pii } : {}),
            storage: platform.store,
            searchRecords: new PrismaSearchRecordService({
              db: options.db,
              audit: platform.audit,
              authz: options.authz ?? (databaseAuthz as AuthzService),
            }),
            manifests,
            ...(services.settings ? { settings: services.settings } : {}),
            ...(deadlineService ? { deadlines: deadlineService } : {}),
            ...(esignModule ? { esignToken: ESIGN_SERVICE } : {}),
            ...(documents ? { documentsToken: DOCUMENT_SERVICE } : {}),
            reexport: [
              ...(esignModule ? [esignModule] : []),
              ...(tasksModule ? [tasksModule] : []),
              ...(referentialsModule ? [referentialsModule] : []),
            ],
            ...(options.now ? { now: options.now } : {}),
          })
        : undefined;
    return {
      module: AppModule,
      imports: [
        CoreModule.forRoot({
          config: options.config,
          manifests,
          routes: [
            ...(esignModule ? ESIGN_ROUTES : []),
            ...(referentials ? REFERENTIAL_ROUTES : []),
            ...(tasks ? TASK_ROUTES : []),
            ...(documents ? m0Api.M0_VERSION_CONTENT_ROUTES : []),
            ...(platform && options.db ? INSPECTION_EXTRA_ROUTES : []),
            ...(platform && options.db ? m0Api.M0_QA_INDICATORS_ROUTES : []),
            ...(documents ? RETENTION_EXTRA_ROUTES : []),
            ...(documents ? TEMPLATE_CATALOGUE_ROUTES : []),
            ...(documents ? IMPORT_EXTRA_ROUTES : []),
            ...modules.flatMap((m) => m.routes ?? []),
            ...(platformTokens ? aiSources.AI_SOURCE_ROUTES : []),
            ...(platformTokens ? aiSources.AI_DRAFT_ROUTES : []),
            ...(platformTokens ? aiSources.AI_REVIEW_ROUTES : []),
          ],
          ...(options.authz ? { authz: options.authz } : {}),
          ...(options.db ? { db: options.db } : {}),
          ...(databaseAuthz ? { databaseAuthz } : {}),
          services,
          ...(options.now ? { now: options.now } : {}),
          ...(options.auth ? { auth: options.auth } : {}),
        }),
        ...(platform
          ? [auditApiModule(platform.audit), ApiFilesModule.forRoot(platform.store)]
          : []),
        ...(documents ? [ApiDocumentsModule.forRoot(documents)] : []),
        ...(documents && platform && options.db
          ? [
              ImportsApiModule.forRoot({
                db: options.db,
                platform,
                repository: documents.repository,
                ...(options.importAdapters ? { adapters: options.importAdapters } : {}),
                ...(options.now ? { now: options.now } : {}),
              }),
              CommentsApiModule.forRoot({
                db: options.db,
                audit: platform.audit,
                repository: documents.repository,
                ...(options.now ? { now: options.now } : {}),
              }),
              RetentionApiModule.forRoot({
                db: options.db,
                platform,
                repository: documents.repository,
                ...(options.now ? { now: options.now } : {}),
              }),
            ]
          : []),
        ...(realSettings ? [ConfigApiModule.forRoot(realSettings)] : []),
        ...(options.db && services.settings ? [PrivacyNoticeModule.forRoot(options.db)] : []),
        ...(platform && options.db ? [AccessReportModule.forRoot(options.db)] : []),
        ...(platform && options.db ? [QaIndicatorsModule.forRoot(options.db)] : []),
        ...(platform && options.db && options.search !== false ? [SearchApiModule.forRoot()] : []),
        ...(platform && options.db
          ? [
              InspectionApiModule.forRoot({
                db: options.db,
                audit: platform.audit,
                events: platform.events,
              }),
            ]
          : []),
        ...(esignModule ? [esignModule] : []),
        ...(referentialsModule ? [referentialsModule] : []),
        ...(options.db && (deadlineService || notificationService)
          ? deadlinesModules(options.db, {
              ...(deadlineService ? { deadlines: deadlineService } : {}),
              ...(notificationService ? { notifications: notificationService } : {}),
            })
          : []),
        ...(tasksModule ? [tasksModule] : []),
        ...(platformTokens ? [platformTokens] : []),
        // Sources IA (IA-01 L3) : inertes tant que `m2.ai.asr_drafting.enabled` est faux.
        ...(platformTokens && options.db ? [AiSourcesModule.forRoot({ db: options.db })] : []),
        // Pipeline de génération (IA-01 L4) : inerte tant que le flag et le fournisseur sont désactivés.
        ...(platformTokens && options.db ? [AiDraftingModule.forRoot({ db: options.db })] : []),
        ...(options.imports ?? []),
        ...modules.flatMap((m) => (m.nestModule ? [m.nestModule] : [])),
      ],
    };
  }
}

/** Niveaux de journalisation selon l'environnement. */
function logLevels(config: ApiConfig): LogLevel[] {
  return config.NODE_ENV === 'test' ? ['error', 'warn'] : ['error', 'warn', 'log'];
}

/** Crée et initialise l'application (sans l'écouter). */
export async function createApiApplication(
  options: ApiAppOptions,
): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(options),
    new FastifyAdapter({ trustProxy: false, bodyLimit: 10 * 1024 * 1024 }),
    { logger: apiLogger(logLevels(options.config)), abortOnError: false },
  );
  app.enableShutdownHooks();
  if (options.privacy) {
    // Échecs de connexion : réponses 401/403 des routes d'authentification (aucune valeur lue).
    const privacy = options.privacy;
    app
      .getHttpAdapter()
      .getInstance()
      .addHook('onResponse', async (req, reply) => {
        const path = req.url.split('?')[0] ?? '';
        if (
          /\/api\/v1\/m0\/auth\//.test(path) &&
          (reply.statusCode === 401 || reply.statusCode === 403)
        ) {
          privacy.failedLogin();
        }
      });
  }
  if (options.hardening) {
    applySecurityHardening(
      app.getHttpAdapter().getInstance() as unknown as Parameters<typeof applySecurityHardening>[0],
      options.hardening,
    );
  }
  // CORS avec témoins pour les seules origines admises (application web sur une autre origine).
  const origins = new Set(corsOrigins(options.config));
  if (origins.size > 0) {
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook('onRequest', async (req, reply) => {
      const origin = req.headers.origin;
      if (!origin || !origins.has(origin)) return;
      reply.header('access-control-allow-origin', origin);
      reply.header('access-control-allow-credentials', 'true');
      reply.header('vary', 'Origin');
      if (req.method === 'OPTIONS') {
        reply.header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE');
        reply.header(
          'access-control-allow-headers',
          'content-type,accept,accept-language,x-correlation-id',
        );
        reply.header('access-control-max-age', '600');
        await reply.code(204).send();
      }
    });
  }
  // Téléversements `multipart/form-data` (`POST /api/v1/m0/files`) ; la taille est contrôlée par
  // l'intercepteur des fichiers (`MAX_UPLOAD_BYTES`).
  await app.register(fastifyMultipart as never, {
    limits: { fileSize: m0Api.MAX_UPLOAD_BYTES, files: 1 },
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
