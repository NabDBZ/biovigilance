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
import type { ApiRouteDef, AuthzService, BiovigilModuleManifest } from '@biovigil/contracts';
import { CoreModule, type ApiConfig, type CoreModuleOptions } from './m0-core/core.module/index.js';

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
}

/** Module racine. */
@Module({})
export class AppModule {
  static forRoot(options: ApiAppOptions): DynamicModule {
    const modules = options.modules ?? [];
    return {
      module: AppModule,
      imports: [
        CoreModule.forRoot({
          config: options.config,
          manifests: modules.map((m) => m.manifest),
          routes: modules.flatMap((m) => m.routes ?? []),
          ...(options.authz ? { authz: options.authz } : {}),
          ...(options.db ? { db: options.db } : {}),
          ...(options.services ? { services: options.services } : {}),
          ...(options.now ? { now: options.now } : {}),
          ...(options.auth ? { auth: options.auth } : {}),
        }),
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
    { logger: logLevels(options.config), abortOnError: false },
  );
  app.enableShutdownHooks();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
