/**
 * Module Nest de M5 (veille et homologations). Il reçoit sa plateforme ({@link M5Platform}, valeur
 * ou fabrique sur les jetons de M0), son dépôt et ses options, assemble les services
 * ({@link createM5Services}) et expose les contrôleurs `/api/v1/m5` (jalon D6).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { M5Platform } from './common/platform.js';
import { M5_CONTROLLERS, M5_SERVICES } from './m5-regwatch.controllers.js';
import {
  createM5Services,
  type M5Options,
  type M5Services,
  type M5ServicesDeps,
} from './services.js';
import type { M5Store } from './store/store.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M5FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M5RegwatchModule.forRoot`. */
export interface M5RegwatchModuleConfig {
  platform: M5Platform | M5FactoryDef<M5Platform>;
  store: M5Store;
  options: M5Options;
  /** Services déjà assemblés (banc d'essai). */
  services?: M5Services;
  /** Dépendances facultatives (file du travailleur, fichiers antérieurs, rendu PDF…). */
  deps?: Omit<M5ServicesDeps, 'platform' | 'store' | 'options'>;
}

const PLATFORM = 'biovigil:m5:Platform';

function provider<T>(token: string, def: T | M5FactoryDef<T>): Provider {
  const d = def as Partial<M5FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Module Nest de M5. */
@Module({})
export class M5RegwatchModule {
  static forRoot(config: M5RegwatchModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(PLATFORM, config.platform),
      {
        provide: M5_SERVICES,
        inject: [PLATFORM],
        useFactory: (platform: M5Platform) =>
          config.services ??
          createM5Services({
            ...(config.deps ?? {}),
            platform,
            store: config.store,
            options: config.options,
          }),
      },
    ];
    return {
      module: M5RegwatchModule,
      controllers: [...M5_CONTROLLERS],
      providers,
      exports: [M5_SERVICES],
    };
  }
}
