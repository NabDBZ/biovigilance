/**
 * Fournisseurs Nest des suivis (lot M1-25). Dépôt et dépôt documentaire de la lettre fournis par la
 * configuration du module (PostgreSQL et M0 en production) ; à défaut, dépôt en mémoire et lettre
 * non déposée.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { FollowUpService, type FollowUpLetterSink } from './followup.service.js';
import { InMemoryFollowUpStore, type FollowUpStore } from './store.js';

/** Jetons des suivis. */
export const M1_FOLLOWUP_TOKENS = {
  store: 'biovigil:m1:FollowUpStore',
  letters: 'biovigil:m1:FollowUpLetterSink',
  service: 'biovigil:m1:FollowUpService',
} as const;

/** Dépendances des suivis. */
export interface M1FollowUpConfig {
  store?: FollowUpStore;
  letters?: FollowUpLetterSink;
}

/** Fournisseurs des suivis. */
export function followUpProviders(config: M1FollowUpConfig = {}): Provider[] {
  return [
    { provide: M1_FOLLOWUP_TOKENS.store, useValue: config.store ?? new InMemoryFollowUpStore() },
    { provide: M1_FOLLOWUP_TOKENS.letters, useValue: config.letters ?? null },
    {
      provide: M1_FOLLOWUP_TOKENS.service,
      inject: [
        M1_TOKENS.platform,
        M1_TOKENS.cases,
        M1_FOLLOWUP_TOKENS.store,
        M1_FOLLOWUP_TOKENS.letters,
      ],
      useFactory: (
        p: M1Platform,
        cases: CaseService,
        store: FollowUpStore,
        letters: FollowUpLetterSink | null,
      ) => new FollowUpService(p, cases, store, letters ?? undefined),
    },
  ];
}
