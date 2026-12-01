/**
 * Jetons et fournisseurs Nest de la causalité (lot M1-23).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { CausalityService } from './causality.service.js';

/** Jetons d'injection de la causalité. */
export const M1_CAUSALITY_TOKENS = {
  causality: 'biovigil:m1:CausalityService',
} as const;

/** Fournisseurs de la causalité. */
export const CAUSALITY_PROVIDERS: Provider[] = [
  {
    provide: M1_CAUSALITY_TOKENS.causality,
    inject: [M1_TOKENS.platform, M1_TOKENS.cases],
    useFactory: (p: M1Platform, cases: CaseService) => new CausalityService(p, cases),
  },
];
