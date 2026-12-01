/**
 * Module Nest de M7 (qualité, validation, Loi 25). Autonome : il reçoit sa plateforme
 * ({@link M7Platform}) et son dépôt ({@link M7Store}) par `forRoot` (valeur ou fabrique sur les
 * jetons de M0), expose ses services sous {@link M7_TOKENS} et ses contrôleurs sous
 * `/api/v1/m7`. Il est monté par `apps/api/src/modules/m7.ts`.
 *
 * @packageDocumentation
 */
import {
  Module,
  type DynamicModule,
  type FactoryProvider,
  type Provider,
  type Type,
} from '@nestjs/common';
import type { M7Platform } from './common/platform.js';
import { M7_TOKENS } from './common/tokens.js';
import { ValidationController } from './releases/validation.controller.js';
import { DossiersController } from './dashboards/dossiers.controller.js';
import { ManualTestsController } from './manual-tests/manual-tests.controller.js';
import { RiskAssessmentsController, SystemsController } from './systems/systems.controller.js';
import { ContinuityController } from './continuity/continuity.controller.js';
import { GvpDashboardController } from './dashboards/gvp-dashboard.controller.js';
import { InspectorController } from './inspector/inspector.controller.js';
import {
  InspectionsController,
  InspectorRequestsController,
  ObservationsController,
  ProvideRequestController,
} from './inspections/inspections.controller.js';
import { IncidentsController } from './privacy/incidents/incidents.controller.js';
import {
  EfvpApproveController,
  EfvpCrudController,
  M7_TRANSFERS_TOKEN,
  TransfersController,
} from './privacy/efvp/efvp.controller.js';
import { ReviewsController } from './reviews/reviews.controller.js';
import { AuditFindingsController, AuditsController } from './audits/audits.controller.js';
import { SuppliersController } from './suppliers/suppliers.controller.js';
import { PersonnelController } from './personnel/personnel.controller.js';
import { TrainingController } from './training/training.controller.js';
import { SopsController } from './sops/sops.controller.js';
import { createM7Services, M7_SERVICE_KEYS, type M7Services } from './services.js';
import type { M7Store } from './store/store.js';
import { CapaController } from './capa/capa.controller.js';
import { ChangesController } from './changes/changes.controller.js';
import { DeviationsController } from './deviations/deviations.controller.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M7FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M7QualityModule.forRoot`. */
export interface M7QualityModuleConfig {
  platform: M7Platform | M7FactoryDef<M7Platform>;
  store: M7Store | M7FactoryDef<M7Store>;
}

function provider<T>(token: string, def: T | M7FactoryDef<T>): Provider {
  const d = def as Partial<M7FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Contrôleurs de M7 (un par lot). */
export const M7_CONTROLLERS: Type[] = [
  ValidationController,
  ChangesController,
  DeviationsController,
  CapaController,
  SopsController,
  TrainingController,
  PersonnelController,
  SuppliersController,
  AuditsController,
  AuditFindingsController,
  ReviewsController,
  EfvpApproveController,
  EfvpCrudController,
  TransfersController,
  IncidentsController,
  InspectionsController,
  InspectorRequestsController,
  ObservationsController,
  ProvideRequestController,
  InspectorController,
  GvpDashboardController,
  ContinuityController,
  SystemsController,
  RiskAssessmentsController,
  ManualTestsController,
  DossiersController,
];

/** Jeton de chaque service exposé (clé de {@link M7Services}). */
const SERVICE_TOKENS = Object.fromEntries(M7_SERVICE_KEYS.map((k) => [k, M7_TOKENS[k]])) as Record<
  keyof M7Services,
  string
>;

/** Module Nest de M7. */
@Module({})
export class M7QualityModule {
  static forRoot(config: M7QualityModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M7_TOKENS.platform, config.platform),
      provider(M7_TOKENS.store, config.store),
      {
        provide: M7_TOKENS.services,
        inject: [M7_TOKENS.platform, M7_TOKENS.store],
        useFactory: (p: M7Platform, s: M7Store) => createM7Services(p, s),
      },
      ...Object.entries(SERVICE_TOKENS).map(
        ([key, token]): FactoryProvider => ({
          provide: token,
          inject: [M7_TOKENS.services],
          useFactory: (all: M7Services) => all[key as keyof M7Services],
        }),
      ),
      {
        provide: M7_TRANSFERS_TOKEN,
        inject: [M7_TOKENS.services],
        useFactory: (all: M7Services) => all.efvp.transfers,
      },
    ];
    return {
      module: M7QualityModule,
      controllers: M7_CONTROLLERS,
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
