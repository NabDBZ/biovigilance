/**
 * `CoreModule` (M0 §7.1, lot M0-09) : contexte des requêtes, authentification (bouchon OIDC de
 * dev), garde des permissions (globale, refus par défaut), filtre d'erreurs sans PII, registre des
 * manifestes de modules et endpoints de plateforme.
 *
 * @packageDocumentation
 */
import {
  Module,
  RequestMethod,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type {
  ApiRouteDef,
  AuditService,
  AuthzService,
  BiovigilModuleManifest,
  EventBus,
  SettingsService,
} from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import type { PrismaAuthzService } from '@biovigil/identity/authz';
import { PermissionGuard } from '@biovigil/identity/guard';
import { createAuthenticator } from '../context/authenticator.js';
import { RequestContextMiddleware } from '../context/request-context.middleware.js';
import { BiovigilExceptionFilter } from '../errors/biovigil-exception.filter.js';
import { RbacAuthzService } from '../guards/rbac-authz.service.js';
import { ManifestRegistry } from '../manifest-loader/manifest-registry.js';
import { createDatabaseAuthz, rolesComponents } from '../roles/index.js';
import {
  authComponents,
  serviceAccountAuthenticator,
  type AuthModuleOptions,
} from '../auth/index.js';
import type { ApiConfig } from './config.js';
import { PlatformController } from './platform.controller.js';
import { AUTHENTICATOR, CORE_MODULE_OPTIONS, CORE_SERVICE_TOKENS } from './tokens.js';

export * from './config.js';
export * from './tokens.js';
export { PlatformController } from './platform.controller.js';

/** Options de `CoreModule.forRoot`. */
export interface CoreModuleOptions {
  config: ApiConfig;
  /** Manifestes des modules enregistrés (validés au démarrage). */
  manifests?: readonly BiovigilModuleManifest[];
  /** Routes déclarées des modules (OpenAPI). */
  routes?: readonly ApiRouteDef[];
  /**
   * Autorisation à utiliser (ex. simulacre de `@biovigil/testing`). Par défaut : autorisation sur
   * la base si `db` est fourni (lot M0-13), sinon RBAC provisoire sur les rôles du jeton.
   */
  authz?: AuthzService;
  /** Client Prisma (`@biovigil/db`) : rôles et attributions en base. */
  db?: PrismaClient;
  /**
   * Autorisation sur la base déjà construite (partagée avec les services transverses, ex. la
   * lecture de l'audit) ; par défaut, construite à partir de `db`.
   */
  databaseAuthz?: PrismaAuthzService;
  /** Services transverses fournis à l'application (audit, bus, paramètres). */
  services?: { audit?: AuditService; events?: EventBus; settings?: SettingsService };
  /** Horloge (tests). */
  now?: () => Date;
  /** Authentification OIDC (lot M0-11) : fournisseur d'identité, sessions. */
  auth?: AuthModuleOptions;
}

/** Module socle de l'API. */
@Module({})
export class CoreModule implements NestModule {
  static forRoot(options: CoreModuleOptions): DynamicModule {
    // Validation des manifestes dès la construction : l'API ne démarre pas si l'un est invalide.
    const registry = new ManifestRegistry(options.manifests ?? []);
    const deps = options.db
      ? {
          db: options.db,
          ...options.services,
          ...(options.now ? { now: options.now } : {}),
        }
      : undefined;
    const dbAuthz = deps
      ? (options.databaseAuthz ?? createDatabaseAuthz(deps, registry))
      : undefined;
    const roles =
      deps && dbAuthz ? rolesComponents(deps, dbAuthz) : { controllers: [], providers: [] };
    const services = options.services ?? {};
    const auth =
      deps && dbAuthz
        ? authComponents(
            {
              config: options.config,
              db: deps.db,
              authz: dbAuthz,
              ...(services.audit ? { audit: services.audit } : {}),
              ...(services.events ? { events: services.events } : {}),
              ...(services.settings ? { settings: services.settings } : {}),
              ...(options.now ? { now: options.now } : {}),
            },
            options.auth,
          )
        : { controllers: [], providers: [] };
    const serviceAuth =
      deps && dbAuthz
        ? serviceAccountAuthenticator(
            {
              config: options.config,
              db: deps.db,
              authz: dbAuthz,
              catalog: registry,
              ...(services.audit ? { audit: services.audit } : {}),
              ...(services.events ? { events: services.events } : {}),
              ...(options.now ? { now: options.now } : {}),
            },
            options.auth,
          )
        : undefined;
    const serviceProviders = [
      ...(services.audit ? [{ provide: CORE_SERVICE_TOKENS.audit, useValue: services.audit }] : []),
      ...(services.events
        ? [{ provide: CORE_SERVICE_TOKENS.events, useValue: services.events }]
        : []),
      ...(services.settings
        ? [{ provide: CORE_SERVICE_TOKENS.settings, useValue: services.settings }]
        : []),
    ];
    const providers = [
      { provide: CORE_MODULE_OPTIONS, useValue: options },
      { provide: ManifestRegistry, useValue: registry },
      {
        provide: AUTHENTICATOR,
        useValue: createAuthenticator(
          options.config,
          registry,
          'authenticator' in auth ? auth.authenticator : undefined,
          serviceAuth,
        ),
      },
      {
        provide: CORE_SERVICE_TOKENS.authz,
        useValue: options.authz ?? dbAuthz ?? new RbacAuthzService(registry),
      },
      ...serviceProviders,
      ...roles.providers,
      ...auth.providers,
    ];
    return {
      module: CoreModule,
      global: true,
      controllers: [PlatformController, ...roles.controllers, ...auth.controllers],
      providers: [
        ...providers,
        RequestContextMiddleware,
        { provide: APP_GUARD, useClass: PermissionGuard },
        { provide: APP_FILTER, useClass: BiovigilExceptionFilter },
      ],
      exports: [
        ManifestRegistry,
        CORE_SERVICE_TOKENS.authz,
        AUTHENTICATOR,
        CORE_MODULE_OPTIONS,
        ...serviceProviders.map((p) => p.provide),
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestContextMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
