/**
 * Module Nest de M8 (statistiques) : reçoit sa plateforme ({@link M8Platform}, valeur ou fabrique
 * sur les jetons de M0) et son dépôt, assemble les services ({@link createM8Services}), expose
 * les contrôleurs `/api/v1/m8` et enregistre les consommateurs d'événements de projection
 * (hébergés par l'API, décision 2026-11-29b).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { M8Platform } from './common/platform.js';
import { M8_CONTROLLERS, M8_SERVICES } from './m8-stats.controllers.js';
import { createM8Services, type M8Services } from './services.js';
import type { M8Store } from './store/store.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M8FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M8StatsModule.forRoot`. */
export interface M8StatsModuleConfig {
  platform: M8Platform | M8FactoryDef<M8Platform>;
  store: M8Store;
  /** Services déjà assemblés (banc d'essai). */
  services?: M8Services;
}

/** Jeton de la plateforme. */
export const M8_PLATFORM = 'biovigil:m8:Platform';

function provider<T>(token: string, def: T | M8FactoryDef<T>): Provider {
  const d = def as Partial<M8FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Module Nest de M8. */
@Module({})
export class M8StatsModule {
  static forRoot(config: M8StatsModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M8_PLATFORM, config.platform),
      {
        provide: M8_SERVICES,
        inject: [M8_PLATFORM],
        useFactory: (platform: M8Platform) =>
          config.services ?? createM8Services({ platform, store: config.store }),
      },
    ];
    return {
      module: M8StatsModule,
      controllers: [...M8_CONTROLLERS],
      providers,
      exports: [M8_SERVICES, M8_PLATFORM],
    };
  }
}
