/**
 * Jetons et fournisseurs Nest de l'orchestration de soumission (lot M1-27).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { M1DeadlineScheduler } from '../deadlines/m1-deadlines.service.js';
import { IcsrSubmissionService, type M1SubmissionDeps } from './submission.service.js';

/** Jetons d'injection de la soumission. */
export const M1_SUBMISSION_TOKENS = {
  submission: 'biovigil:m1:SubmissionService',
  deps: 'biovigil:m1:SubmissionDeps',
} as const;

/** Fournisseurs de la soumission (dépendances propres fournies par l'intégration). */
export function submissionProviders(deps: M1SubmissionDeps): Provider[] {
  return [
    { provide: M1_SUBMISSION_TOKENS.deps, useValue: deps },
    {
      provide: M1_SUBMISSION_TOKENS.submission,
      inject: [M1_TOKENS.platform, M1_TOKENS.cases, M1_TOKENS.deadlines, M1_SUBMISSION_TOKENS.deps],
      useFactory: (
        p: M1Platform,
        cases: CaseService,
        scheduler: M1DeadlineScheduler,
        d: M1SubmissionDeps,
      ) => new IcsrSubmissionService(p, cases, scheduler, d),
    },
  ];
}
