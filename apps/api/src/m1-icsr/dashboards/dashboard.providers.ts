/**
 * Fournisseurs Nest du tableau de bord (lot M1-31). Les dépôts de messages, d'échanges et de suivis
 * sont lus s'ils sont fournis par le module (injection facultative).
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import { M1_FOLLOWUP_TOKENS } from '../followup/followup.providers.js';
import type { FollowUpStore } from '../followup/store.js';
import { M1_PARTNER_TOKENS } from '../partners/partner.providers.js';
import type { PartnerStore } from '../partners/store.js';
import type { IcsrRepository } from '../store/repository.js';
import { M1_SUBMISSION_TOKENS } from '../submission/submission.providers.js';
import type { M1SubmissionDeps } from '../submission/submission.service.js';
import { ComplianceDashboardService } from './dashboard.service.js';

/** Jetons du tableau de bord. */
export const M1_DASHBOARD_TOKENS = { service: 'biovigil:m1:ComplianceDashboardService' } as const;

/** Fournisseurs du tableau de bord. */
export const DASHBOARD_PROVIDERS: Provider[] = [
  {
    provide: M1_DASHBOARD_TOKENS.service,
    inject: [
      M1_TOKENS.platform,
      M1_TOKENS.repository,
      { token: M1_SUBMISSION_TOKENS.deps, optional: true },
      { token: M1_FOLLOWUP_TOKENS.store, optional: true },
      { token: M1_PARTNER_TOKENS.store, optional: true },
    ],
    useFactory: (
      p: M1Platform,
      repo: IcsrRepository,
      submission?: M1SubmissionDeps,
      followUps?: FollowUpStore,
      partners?: PartnerStore,
    ) =>
      new ComplianceDashboardService(p, repo, {
        ...(submission?.messages ? { messages: submission.messages } : {}),
        ...(followUps ? { followUps } : {}),
        ...(partners ? { partners } : {}),
        ...(submission?.options?.hcProfile ? { hcProfile: submission.options.hcProfile } : {}),
      }),
  },
];
