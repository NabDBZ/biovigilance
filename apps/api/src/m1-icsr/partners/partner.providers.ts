/**
 * Fournisseurs Nest des partenaires (lot M1-29). Les ports (annuaire des partenaires, fichiers,
 * dépôt du rapport, `TransferGuard`) viennent de la configuration ; sans annuaire ni garde, tout
 * envoi sortant est refusé (valeur prudente).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { TransferGuard } from '@biovigil/contracts';
import type { CaseService } from '../cases/case.service.js';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { ImportFileSource } from '../intake/connectors/connectors.service.js';
import type { IcsrRepository } from '../store/repository.js';
import {
  PartnerService,
  type PartnerDirectory,
  type ReconciliationReportSink,
} from './partner.service.js';
import { InMemoryPartnerStore, type PartnerStore } from './store.js';

/** Jetons des partenaires. */
export const M1_PARTNER_TOKENS = {
  config: 'biovigil:m1:PartnersConfig',
  store: 'biovigil:m1:PartnerStore',
  service: 'biovigil:m1:PartnerService',
} as const;

/** Configuration des partenaires. */
export interface M1PartnersConfig {
  store?: PartnerStore;
  directory?: PartnerDirectory;
  transferGuard?: TransferGuard;
  files?: ImportFileSource;
  reports?: ReconciliationReportSink;
}

/** Fournisseurs des partenaires. */
export function partnerProviders(config: M1PartnersConfig = {}): Provider[] {
  return [
    { provide: M1_PARTNER_TOKENS.config, useValue: config },
    { provide: M1_PARTNER_TOKENS.store, useValue: config.store ?? new InMemoryPartnerStore() },
    {
      provide: M1_PARTNER_TOKENS.service,
      inject: [
        M1_TOKENS.platform,
        M1_TOKENS.repository,
        M1_TOKENS.cases,
        M1_PARTNER_TOKENS.config,
        M1_PARTNER_TOKENS.store,
      ],
      useFactory: (
        p: M1Platform,
        repo: IcsrRepository,
        cases: CaseService,
        c: M1PartnersConfig,
        store: PartnerStore,
      ) =>
        new PartnerService(p, repo, cases, {
          store,
          directory: c.directory ?? { organizationOf: async () => undefined },
          ...(c.transferGuard ? { transferGuard: c.transferGuard } : {}),
          ...(c.files ? { files: c.files } : {}),
          ...(c.reports ? { reports: c.reports } : {}),
        }),
    },
  ];
}
