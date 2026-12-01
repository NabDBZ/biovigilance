/**
 * Jetons et fournisseurs Nest de MedDRA (lots M1-13 et M1-14). Le dépôt (`MeddraStore`) et la
 * source des fichiers téléversés (`MeddraFileSource`, stockage M0) sont fournis par la coquille
 * `apps/api` ; le service se construit sur la plateforme de M1 (`M1_TOKENS.platform`).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { MeddraService, type MeddraFileSource } from './meddra.service.js';
import type { MeddraStore } from './store.js';
import type { IcsrRepository } from '../store/repository.js';
import { MeddraUpversionService } from './upversion/upversion.service.js';
import type { MeddraUsageSource } from './upversion/usage.js';

/** Jetons d'injection MedDRA. */
export const M1_MEDDRA_TOKENS = {
  store: 'biovigil:m1:MeddraStore',
  files: 'biovigil:m1:MeddraFileSource',
  meddra: 'biovigil:m1:MeddraService',
  upversion: 'biovigil:m1:MeddraUpversionService',
  usage: 'biovigil:m1:MeddraUsageSource',
} as const;

/** Dépendances MedDRA fournies par la coquille. */
export interface M1MeddraConfig {
  store: MeddraStore;
  files: MeddraFileSource;
  /** Usages des termes dans les cas ouverts et les RSI (lot M1-14, rapport d'impact). */
  usage: MeddraUsageSource;
}

/** Fournisseurs du service MedDRA. */
export function meddraProviders(config: M1MeddraConfig): Provider[] {
  return [
    { provide: M1_MEDDRA_TOKENS.store, useValue: config.store },
    { provide: M1_MEDDRA_TOKENS.files, useValue: config.files },
    {
      provide: M1_MEDDRA_TOKENS.meddra,
      inject: [M1_TOKENS.platform, M1_MEDDRA_TOKENS.store, M1_MEDDRA_TOKENS.files],
      useFactory: (p: M1Platform, store: MeddraStore, files: MeddraFileSource) =>
        new MeddraService(p, store, files),
    },
    { provide: M1_MEDDRA_TOKENS.usage, useValue: config.usage },
    {
      provide: M1_MEDDRA_TOKENS.upversion,
      inject: [
        M1_TOKENS.platform,
        M1_MEDDRA_TOKENS.meddra,
        M1_MEDDRA_TOKENS.usage,
        M1_TOKENS.repository,
      ],
      useFactory: (
        p: M1Platform,
        meddra: MeddraService,
        usage: MeddraUsageSource,
        repo: IcsrRepository,
      ) => new MeddraUpversionService(p, meddra, usage, repo),
    },
  ];
}
