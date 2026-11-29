/**
 * Assemblage des services de domaine de M5 à partir de la plateforme et du dépôt.
 *
 * @packageDocumentation
 */
import { M5Flags } from './common/flags.js';
import type { M5Platform } from './common/platform.js';
import { ReferenceService } from './reference/reference.service.js';
import type { M5Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M5ServicesDeps {
  platform: M5Platform;
  store: M5Store;
}

/** Services de M5. */
export interface M5Services {
  flags: M5Flags;
  reference: ReferenceService;
}

/** Construit les services de M5. */
export function createM5Services(deps: M5ServicesDeps): M5Services {
  const { platform, store } = deps;
  const flags = new M5Flags(platform.settings);
  const reference = new ReferenceService(platform, store);
  return { flags, reference };
}
