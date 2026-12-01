/**
 * Module Nest de M3 (veille bibliographique). Autonome : il reçoit ses dépendances de plateforme
 * ({@link M3Platform}) et son dépôt ({@link M3Store}) par `forRoot` (valeur ou fabrique sur les
 * jetons de M0), expose ses services sous {@link M3_TOKENS} et ses contrôleurs sous `/api/v1/m3`.
 * Monté par `apps/api/src/modules/m3.ts`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { RequestContext } from '@biovigil/contracts';
import type { M3Platform } from './common/platform.js';
import { M3_TOKENS } from './common/tokens.js';
import { M3_CONTROLLERS, M3_SERVICE_TOKENS } from './m3-literature.controllers.js';
import { createM3Services, type M3Services } from './services.js';
import type { M3Store } from './store/store.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M3FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M3LiteratureModule.forRoot`. */
export interface M3LiteratureModuleConfig {
  platform: M3Platform | M3FactoryDef<M3Platform>;
  store: M3Store | M3FactoryDef<M3Store>;
  systemContext: () => RequestContext;
  /** Services déjà assemblés (banc d'essai). */
  services?: M3Services;
}

function provider<T>(token: string, def: T | M3FactoryDef<T>): Provider {
  const d = def as Partial<M3FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Module Nest de M3. */
@Module({})
export class M3LiteratureModule {
  static forRoot(config: M3LiteratureModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M3_TOKENS.platform, config.platform),
      provider(M3_TOKENS.store, config.store),
      {
        provide: M3_TOKENS.services,
        inject: [M3_TOKENS.platform, M3_TOKENS.store],
        useFactory: (platform: M3Platform, store: M3Store) =>
          config.services ??
          createM3Services({ platform, store, systemContext: config.systemContext }),
      },
      ...M3_SERVICE_TOKENS.map(
        ([token, key]): Provider => ({
          provide: token,
          inject: [M3_TOKENS.services],
          useFactory: (s: M3Services) => s[key],
        }),
      ),
    ];
    return {
      module: M3LiteratureModule,
      controllers: [...M3_CONTROLLERS],
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
