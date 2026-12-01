/**
 * Fournisseurs Nest des liens avec M4 (lot M1-33). Le crochet de l'intake est branché à la création
 * du service.
 *
 * @packageDocumentation
 */
import type { FactoryProvider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IcsrRepository } from '../store/repository.js';
import type { IntakeService } from '../validity/intake.service.js';
import { M4BridgeService } from './m4-bridge.service.js';

/** Jetons des liens avec M4. */
export const M1_M4_TOKENS = { bridge: 'biovigil:m1:M4BridgeService' } as const;

/** Fournisseurs des liens avec M4. */
export const M4_BRIDGE_PROVIDERS: FactoryProvider[] = [
  {
    provide: M1_M4_TOKENS.bridge,
    inject: [M1_TOKENS.platform, M1_TOKENS.repository, M1_TOKENS.cases, M1_TOKENS.intakes],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      cases: CaseService,
      intakes: IntakeService,
    ) => {
      const bridge = new M4BridgeService(p, repo, cases);
      bridge.attach(intakes);
      return bridge;
    },
  },
];
