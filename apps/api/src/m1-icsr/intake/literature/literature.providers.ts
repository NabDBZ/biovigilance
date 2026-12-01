/**
 * Fournisseurs Nest de la création depuis la littérature (lot M1-38).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../../cases/case.service.js';
import type { M1Platform } from '../../common/platform.js';
import { M1_TOKENS } from '../../common/tokens.js';
import type { IcsrRepository } from '../../store/repository.js';
import type { IntakeService } from '../../validity/intake.service.js';
import { M1_DUPLICATE_TOKENS } from '../../duplicates/duplicates.providers.js';
import type { DuplicateScreen } from '../../duplicates/ports.js';
import { LiteratureCaseService } from './literature.service.js';

/** Jetons de la littérature. */
export const M1_LITERATURE_TOKENS = { service: 'biovigil:m1:LiteratureCaseService' } as const;

/** Fournisseurs de la littérature. */
export const LITERATURE_PROVIDERS: Provider[] = [
  {
    provide: M1_LITERATURE_TOKENS.service,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.repository,
      M1_TOKENS.intakes,
      M1_TOKENS.cases,
      M1_DUPLICATE_TOKENS.screen,
    ],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      intakes: IntakeService,
      cases: CaseService,
      duplicates: DuplicateScreen,
    ) => new LiteratureCaseService(p, repo, intakes, cases, { duplicates }),
  },
];
