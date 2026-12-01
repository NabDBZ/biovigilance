/**
 * Fournisseurs Nest des doublons (lot M1-18). Le dépôt est celui de la configuration du module
 * (PostgreSQL en production) ; à défaut, un dépôt en mémoire (banc d'essai).
 *
 * @packageDocumentation
 */
import type { FactoryProvider, Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { M1_NULLIFICATION_TOKENS } from '../nullification/nullification.providers.js';
import type { NullificationService } from '../nullification/nullification.service.js';
import type { IcsrRepository } from '../store/repository.js';
import type { IntakeService } from '../validity/intake.service.js';
import { DuplicateService } from './duplicate.service.js';
import { InMemoryDuplicateStore, type DuplicateStore } from './store.js';

/** Jetons des doublons. */
export const M1_DUPLICATE_TOKENS = {
  store: 'biovigil:m1:DuplicateStore',
  service: 'biovigil:m1:DuplicateService',
  screen: 'biovigil:m1:DuplicateScreen',
} as const;

/** Fournisseurs des doublons. */
export function duplicateProviders(store?: DuplicateStore): Provider[] {
  const service: FactoryProvider = {
    provide: M1_DUPLICATE_TOKENS.service,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.repository,
      M1_DUPLICATE_TOKENS.store,
      M1_TOKENS.cases,
      M1_TOKENS.intakes,
      { token: M1_NULLIFICATION_TOKENS.service, optional: true },
    ],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      s: DuplicateStore,
      cases: CaseService,
      intakes: IntakeService,
      nullification?: NullificationService,
    ) => new DuplicateService(p, repo, s, cases, intakes, nullification ?? undefined),
  };
  return [
    { provide: M1_DUPLICATE_TOKENS.store, useValue: store ?? new InMemoryDuplicateStore() },
    service,
    { provide: M1_DUPLICATE_TOKENS.screen, useExisting: M1_DUPLICATE_TOKENS.service },
  ];
}
