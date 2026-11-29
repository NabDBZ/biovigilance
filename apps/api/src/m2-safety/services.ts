/**
 * Assemblage des services de M2 sur une plateforme et un dépôt.
 *
 * @packageDocumentation
 */
import type { M2Platform } from './common/platform.js';
import { ReferenceService } from './reference/reference.service.js';
import type { M2Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M2ServicesDeps {
  platform: M2Platform;
  store: M2Store;
}

/** Services de M2. */
export interface M2Services {
  reference: ReferenceService;
}

/** Construit les services de M2. */
export function createM2Services(deps: M2ServicesDeps): M2Services {
  const reference = new ReferenceService(deps.platform, deps.store);
  return { reference };
}
