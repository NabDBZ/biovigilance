/**
 * Fournisseurs Nest du mode dégradé (lot M1-37).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IntakeService } from '../validity/intake.service.js';
import { FallbackService } from './fallback.service.js';
import { InMemoryFallbackStore, type FallbackStore } from './store.js';

/** Jetons du mode dégradé. */
export const M1_FALLBACK_TOKENS = {
  store: 'biovigil:m1:FallbackStore',
  service: 'biovigil:m1:FallbackService',
} as const;

/** Fournisseurs du mode dégradé. */
export function fallbackProviders(store?: FallbackStore): Provider[] {
  return [
    { provide: M1_FALLBACK_TOKENS.store, useValue: store ?? new InMemoryFallbackStore() },
    {
      provide: M1_FALLBACK_TOKENS.service,
      inject: [M1_TOKENS.platform, M1_TOKENS.intakes, M1_TOKENS.cases, M1_FALLBACK_TOKENS.store],
      useFactory: (p: M1Platform, intakes: IntakeService, cases: CaseService, s: FallbackStore) =>
        new FallbackService(p, intakes, cases, s),
    },
  ];
}
