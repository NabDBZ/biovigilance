/**
 * Module Nest de M6 (soumissions). Autonome : il reçoit ses dépendances de plateforme
 * ({@link M6Platform}) et son dépôt ({@link M6Store}) par `forRoot` (valeur ou fabrique sur les
 * jetons de M0), puis expose ses services sous {@link M6_TOKENS} et ses contrôleurs sous
 * `/api/v1/m6`. Il n'est pas monté dans `main.ts` : la coquille l'enregistre (voir le rapport
 * d'intégration et `docs` du lot).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import type { M6Platform } from './common/platform.js';
import { M6_TOKENS } from './common/tokens.js';
import { EnrollmentService } from './enrollments/enrollment.service.js';
import { EnrollmentsController } from './enrollments/enrollments.controller.js';
import type { M6Store } from './store/store.js';
import { SubmissionService } from './submissions/submission.service.js';
import { SubmissionsController } from './submissions/submissions.controller.js';
import {
  M6_EXTRA_CONTROLLERS,
  m6ExtraProviders,
  type M6ExtraConfig,
} from './m6-submissions.providers.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M6FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M6SubmissionsModule.forRoot`. */
export interface M6SubmissionsModuleConfig extends M6ExtraConfig {
  platform: M6Platform | M6FactoryDef<M6Platform>;
  store: M6Store | M6FactoryDef<M6Store>;
}

function provider<T>(token: string, def: T | M6FactoryDef<T>): Provider {
  const d = def as Partial<M6FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Module Nest de M6. */
@Module({})
export class M6SubmissionsModule {
  static forRoot(config: M6SubmissionsModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M6_TOKENS.platform, config.platform),
      provider(M6_TOKENS.store, config.store),
      {
        provide: M6_TOKENS.enrollments,
        inject: [M6_TOKENS.platform, M6_TOKENS.store],
        useFactory: (p: M6Platform, s: M6Store) => new EnrollmentService(p, s),
      },
      {
        provide: M6_TOKENS.submissions,
        inject: [M6_TOKENS.platform, M6_TOKENS.store, M6_TOKENS.enrollments],
        useFactory: (p: M6Platform, s: M6Store, e: EnrollmentService) =>
          new SubmissionService(p, s, e),
      },
      ...m6ExtraProviders(config),
    ];
    return {
      module: M6SubmissionsModule,
      controllers: [SubmissionsController, EnrollmentsController, ...M6_EXTRA_CONTROLLERS],
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
