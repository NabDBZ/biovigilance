/**
 * Module Nest de M2 (rapports périodiques et signaux). Autonome : il reçoit sa plateforme
 * ({@link M2Platform}), son dépôt ({@link M2Store}) et ses ports vers M1, M3 et M6 par `forRoot`
 * (valeur ou fabrique sur les jetons de M0), puis expose ses services sous {@link M2_TOKENS} et
 * ses contrôleurs sous `/api/v1/m2`. Monté par `apps/api/src/modules/m2.ts`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { M2Platform } from './common/platform.js';
import { M2_TOKENS } from './common/tokens.js';
import { M2_CONTROLLERS } from './m2-safety.controllers.js';
import {
  createM2Services,
  registerM2Subscriptions,
  type M2Services,
  type M2ServicesDeps,
} from './services.js';
import type { M2Store } from './store/store.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M2FactoryDef<T> {
  inject: (string | { token: string; optional: boolean })[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M2SafetyModule.forRoot`. */
export interface M2SafetyModuleConfig {
  platform: M2Platform | M2FactoryDef<M2Platform>;
  store: M2Store | M2FactoryDef<M2Store>;
  /** Ports et options de l'assemblage (hors plateforme et dépôt). */
  deps?: Omit<M2ServicesDeps, 'platform' | 'store'>;
  /** Services déjà assemblés (banc d'essai). */
  services?: M2Services;
}

function provider<T>(token: string, def: T | M2FactoryDef<T>): Provider {
  const d = def as Partial<M2FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

function service(token: string, pick: (s: M2Services) => unknown): Provider {
  return { provide: token, inject: [M2_TOKENS.services], useFactory: pick };
}

/** Services exposés sous leur jeton. */
const SERVICE_TOKENS: [string, (s: M2Services) => unknown][] = [
  [M2_TOKENS.reference, (s) => s.reference],
  [M2_TOKENS.scheduler, (s) => s.scheduler],
  [M2_TOKENS.exposure, (s) => s.exposure],
  [M2_TOKENS.compilation, (s) => s.compilation],
  [M2_TOKENS.documents, (s) => s.documents],
  [M2_TOKENS.notices, (s) => s.notices],
  [M2_TOKENS.reports, (s) => s.reports],
  [M2_TOKENS.hcRequests, (s) => s.hcRequests],
  [M2_TOKENS.signals, (s) => s.signals],
  [M2_TOKENS.foreignActions, (s) => s.foreignActions],
  [M2_TOKENS.jobs, (s) => s.jobs],
  [M2_TOKENS.detection, (s) => s.detection],
  [M2_TOKENS.meetings, (s) => s.meetings],
  [M2_TOKENS.foreignWatch, (s) => s.foreignWatch],
  [M2_TOKENS.rmps, (s) => s.rmps],
  [M2_TOKENS.commitments, (s) => s.commitments],
  [M2_TOKENS.riskComms, (s) => s.riskComms],
  [M2_TOKENS.dashboard, (s) => s.dashboard],
  [M2_TOKENS.inspection, (s) => s.inspection],
];

/** Module Nest de M2. */
@Module({})
export class M2SafetyModule {
  static forRoot(config: M2SafetyModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M2_TOKENS.platform, config.platform),
      provider(M2_TOKENS.store, config.store),
      {
        provide: M2_TOKENS.services,
        inject: [M2_TOKENS.platform, M2_TOKENS.store],
        useFactory: (platform: M2Platform, store: M2Store) => {
          if (config.services) return config.services;
          const services = createM2Services({ ...config.deps, platform, store });
          registerM2Subscriptions(platform, services, store);
          return services;
        },
      },
      ...SERVICE_TOKENS.map(([token, pick]) => service(token, pick)),
    ];
    return {
      module: M2SafetyModule,
      controllers: [...M2_CONTROLLERS],
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
