/**
 * Fournisseurs Nest des exports (lot M1-30). Sans moteur de rendu configuré, les exports sont
 * refusés (`INVALID_STATE`) : jamais de fichier fabriqué hors de M0 documents.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import { BiovigilError } from '@biovigil/contracts';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { SenderInfo } from '../submission/e2b-mapper.js';
import type { IcsrRepository } from '../store/repository.js';
import { ExportService, type ExportRenderer } from './export.service.js';

/** Jetons des exports. */
export const M1_EXPORT_TOKENS = {
  config: 'biovigil:m1:ExportsConfig',
  service: 'biovigil:m1:ExportService',
} as const;

/** Configuration des exports. */
export interface M1ExportsConfig {
  renderer?: ExportRenderer;
  sender?: SenderInfo;
}

const unavailable = (): never => {
  throw new BiovigilError('INVALID_STATE', 'm1.errors.export_renderer_unavailable');
};

/** Fournisseurs des exports. */
export function exportProviders(config: M1ExportsConfig = {}): Provider[] {
  return [
    { provide: M1_EXPORT_TOKENS.config, useValue: config },
    {
      provide: M1_EXPORT_TOKENS.service,
      inject: [M1_TOKENS.platform, M1_TOKENS.repository, M1_TOKENS.cases, M1_EXPORT_TOKENS.config],
      useFactory: (p: M1Platform, repo: IcsrRepository, cases: CaseService, c: M1ExportsConfig) =>
        new ExportService(
          p,
          repo,
          cases,
          c.renderer ?? {
            renderDocument: async () => unavailable(),
            putFile: async () => unavailable(),
          },
          c.sender,
        ),
    },
  ];
}
