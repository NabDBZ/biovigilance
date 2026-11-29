/**
 * Assemblage des services de domaine de M5 à partir de la plateforme et du dépôt.
 *
 * @packageDocumentation
 */
import {
  AuthorizationService,
  type AuthorizationOptions,
} from './authorizations/authorization.service.js';
import { M5Flags } from './common/flags.js';
import type { M5Platform } from './common/platform.js';
import { MilestoneService } from './milestones/milestone.service.js';
import { ReferenceService } from './reference/reference.service.js';
import type { M5Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M5ServicesDeps {
  platform: M5Platform;
  store: M5Store;
  options: M5Options;
}

/** Options de M5. */
export type M5Options = AuthorizationOptions;

/** Services de M5. */
export interface M5Services {
  flags: M5Flags;
  reference: ReferenceService;
  authorizations: AuthorizationService;
  milestones: MilestoneService;
}

/** Construit les services de M5. */
export function createM5Services(deps: M5ServicesDeps): M5Services {
  const { platform, store } = deps;
  const flags = new M5Flags(platform.settings);
  const reference = new ReferenceService(platform, store);
  const authorizations = new AuthorizationService(platform, store, reference, deps.options);
  const milestones = new MilestoneService(platform, store, flags, authorizations);
  return { flags, reference, authorizations, milestones };
}
