/**
 * Module Nest de M4 (rappels, pénuries, plaintes, RSD). Autonome : il reçoit ses dépendances de
 * plateforme ({@link M4Platform}), son dépôt et sa numérotation par `forRoot` (valeur ou fabrique
 * sur les jetons de M0), assemble les services de domaine et expose ses contrôleurs sous
 * `/api/v1/m4`. Monté par la coquille via `apps/api/src/modules/m4.ts`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { RequestContext } from '@biovigil/contracts';
import type { M4NumberAllocator } from './common/numbering.js';
import type { M4Platform } from './common/platform.js';
import { M4_TOKENS } from './common/tokens.js';
import { ComplaintsController, HhaController } from './complaints/complaints.controller.js';
import { RecallExtrasController, RecallsController } from './recalls/core/recalls.controller.js';
import { RsdIncidentsController } from './rsd/incidents/incidents.controller.js';
import { ShortagesController } from './shortages/core/shortages.controller.js';
import { RsdDestructionsController } from './rsd/destruction/destructions.controller.js';
import { ReturnsController } from './returns/returns.controller.js';
import { ImportsController } from './imports/imports.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { M4JobsController } from './jobs/jobs.controller.js';
import { createM4Services, type M4Services } from './services.js';
import type { M4Store } from './store/store.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M4FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M4RecallsModule.forRoot`. */
export interface M4RecallsModuleConfig {
  platform: M4Platform | M4FactoryDef<M4Platform>;
  store: M4Store | M4FactoryDef<M4Store>;
  numbers: M4NumberAllocator | M4FactoryDef<M4NumberAllocator>;
  /** Contexte système (consommateurs, accusés par lien unique). */
  systemContext: () => RequestContext;
  /** Services déjà assemblés (banc d'essai) ; sinon construits ici. */
  services?: M4Services;
}

function provider<T>(token: string, def: T | M4FactoryDef<T>): Provider {
  const d = def as Partial<M4FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Contrôleurs de M4 (ajoutés lot par lot). */
export const M4_CONTROLLERS = [
  ComplaintsController,
  HhaController,
  RecallsController,
  RecallExtrasController,
  RsdIncidentsController,
  ShortagesController,
  RsdDestructionsController,
  ReturnsController,
  ImportsController,
  DashboardController,
  M4JobsController,
];

/** Module Nest de M4. */
@Module({})
export class M4RecallsModule {
  static forRoot(config: M4RecallsModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M4_TOKENS.platform, config.platform),
      provider(M4_TOKENS.store, config.store),
      provider(M4_TOKENS.numbers, config.numbers),
      {
        provide: M4_TOKENS.services,
        inject: [M4_TOKENS.platform, M4_TOKENS.store, M4_TOKENS.numbers],
        useFactory: (platform: M4Platform, store: M4Store, numbers: M4NumberAllocator) =>
          config.services ??
          createM4Services({ platform, store, numbers, systemContext: config.systemContext }),
      },
    ];
    return {
      module: M4RecallsModule,
      controllers: [...M4_CONTROLLERS],
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
