/**
 * Fournisseurs Nest des services de domaine de M1 ajoutés lot après lot (cas, RSI, triage,
 * échéances). Séparés du module pour que chaque lot n'ajoute qu'une entrée.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import { CaseService } from './cases/case.service.js';
import type { M1Platform } from './common/platform.js';
import { M1_TOKENS } from './common/tokens.js';
import type { IcsrPiiCodec } from './crypto/pii-codec.js';
import type { NumberAllocator } from './numbering/numbering.js';
import type { IcsrRepository } from './store/repository.js';
import type { IntakeService } from './validity/intake.service.js';
import { RsiService } from './rsi/rsi.service.js';
import { TriageService } from './triage/triage.service.js';
import { M1DeadlineScheduler } from './deadlines/m1-deadlines.service.js';
import type { CaseService as CaseServiceType } from './cases/case.service.js';
import type { M1Flags } from './common/flags.js';

/** Fournisseurs des services de domaine (au-delà de la réception). */
export const M1_SERVICE_FACTORIES: Provider[] = [
  {
    provide: M1_TOKENS.cases,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.repository,
      M1_TOKENS.numbers,
      M1_TOKENS.codec,
      M1_TOKENS.intakes,
    ],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      numbers: NumberAllocator,
      codec: IcsrPiiCodec,
      intakes: IntakeService,
    ) => new CaseService(p, repo, numbers, codec, intakes),
  },
  {
    provide: M1_TOKENS.rsi,
    inject: [M1_TOKENS.platform, M1_TOKENS.repository, M1_TOKENS.flags],
    useFactory: (p: M1Platform, repo: IcsrRepository, flags: M1Flags) =>
      new RsiService(p, repo, flags),
  },
  {
    provide: M1_TOKENS.deadlines,
    inject: [M1_TOKENS.platform, M1_TOKENS.repository],
    useFactory: (p: M1Platform, repo: IcsrRepository) => new M1DeadlineScheduler(p, repo),
  },
  {
    provide: M1_TOKENS.triage,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.repository,
      M1_TOKENS.cases,
      M1_TOKENS.rsi,
      M1_TOKENS.flags,
      M1_TOKENS.deadlines,
    ],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      cases: CaseServiceType,
      rsi: RsiService,
      flags: M1Flags,
      scheduler: M1DeadlineScheduler,
    ) => new TriageService(p, repo, cases, rsi, flags, scheduler),
  },
];
