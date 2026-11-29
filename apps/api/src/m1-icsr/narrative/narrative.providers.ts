/**
 * Jetons et fournisseurs Nest du récit (lot M1-24) et de la causalité (lot M1-23). Les libellés
 * MedDRA du brouillon viennent du dépôt MedDRA s'il est configuré (`M1IcsrModuleConfig.meddra`).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IcsrPiiCodec } from '../crypto/pii-codec.js';
import { M1_MEDDRA_TOKENS } from '../meddra/meddra.providers.js';
import type { MeddraStore } from '../meddra/store.js';
import { NarrativeService, meddraNamer } from './narrative.service.js';

/** Jetons d'injection du récit. */
export const M1_NARRATIVE_TOKENS = {
  narrative: 'biovigil:m1:NarrativeService',
} as const;

/** Fournisseurs du récit (`withMeddra` : libellés depuis le dépôt MedDRA). */
export function narrativeProviders(withMeddra: boolean): Provider[] {
  return [
    {
      provide: M1_NARRATIVE_TOKENS.narrative,
      inject: [
        M1_TOKENS.platform,
        M1_TOKENS.cases,
        M1_TOKENS.codec,
        ...(withMeddra ? [M1_MEDDRA_TOKENS.store] : []),
      ],
      useFactory: (p: M1Platform, cases: CaseService, codec: IcsrPiiCodec, store?: MeddraStore) =>
        new NarrativeService(p, cases, codec, store ? meddraNamer(store) : undefined),
    },
  ];
}
