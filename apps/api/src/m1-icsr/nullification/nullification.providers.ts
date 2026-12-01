/**
 * Fournisseurs Nest de l'annulation (lot M1-28).
 *
 * @packageDocumentation
 */
import type { FactoryProvider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { M1_SUBMISSION_TOKENS } from '../submission/submission.providers.js';
import { NullificationService, type NullificationMessagePort } from './nullification.service.js';

/** Jetons de l'annulation. */
export const M1_NULLIFICATION_TOKENS = { service: 'biovigil:m1:NullificationService' } as const;

/** Fournisseurs de l'annulation (le service de soumission est facultatif). */
export const NULLIFICATION_PROVIDERS: FactoryProvider[] = [
  {
    provide: M1_NULLIFICATION_TOKENS.service,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.cases,
      { token: M1_SUBMISSION_TOKENS.submission, optional: true },
    ],
    useFactory: (p: M1Platform, cases: CaseService, messages?: NullificationMessagePort) =>
      new NullificationService(p, cases, messages ?? undefined),
  },
];
