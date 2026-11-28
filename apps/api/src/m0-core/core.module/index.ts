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
import type { ApiRouteDef, AuthzService, BiovigilModuleManifest } from '@biovigil/contracts';
import { PermissionGuard } from '@biovigil/identity/guard';
import { createAuthenticator } from '../context/authenticator.js';
import { RequestContextMiddleware } from '../context/request-context.middleware.js';
import { BiovigilExceptionFilter } from '../errors/biovigil-exception.filter.js';
import { RbacAuthzService } from '../guards/rbac-authz.service.js';
import { ManifestRegistry } from '../manifest-loader/manifest-registry.js';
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
  /** Autorisation à utiliser (défaut : RBAC provisoire ; ex. simulacre de `@biovigil/testing`). */
  authz?: AuthzService;
}

/** Module socle de l'API. */
@Module({})
export class CoreModule implements NestModule {
  static forRoot(options: CoreModuleOptions): DynamicModule {
    // Validation des manifestes dès la construction : l'API ne démarre pas si l'un est invalide.
    const registry = new ManifestRegistry(options.manifests ?? []);
    const providers = [
      { provide: CORE_MODULE_OPTIONS, useValue: options },
      { provide: ManifestRegistry, useValue: registry },
      { provide: AUTHENTICATOR, useValue: createAuthenticator(options.config, registry) },
      {
        provide: CORE_SERVICE_TOKENS.authz,
        useValue: options.authz ?? new RbacAuthzService(registry),
      },
    ];
    return {
      module: CoreModule,
      global: true,
      controllers: [PlatformController],
      providers: [
        ...providers,
        RequestContextMiddleware,
        { provide: APP_GUARD, useClass: PermissionGuard },
        { provide: APP_FILTER, useClass: BiovigilExceptionFilter },
      ],
      exports: [ManifestRegistry, CORE_SERVICE_TOKENS.authz, AUTHENTICATOR, CORE_MODULE_OPTIONS],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestContextMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
