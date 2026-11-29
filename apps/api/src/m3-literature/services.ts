/**
 * Assemblage des services de M3 sur une plateforme ({@link M3Platform}) et un dépôt
 * ({@link M3Store}). Chaque lot ajoute son service ici.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import type { M3Platform } from './common/platform.js';
import type { M3Store } from './store/store.js';
import { StrategyService } from './strategies/strategy.service.js';

/** Dépendances de l'assemblage. */
export interface M3ServicesDeps {
  platform: M3Platform;
  store: M3Store;
  /** Contexte du système (travailleur, abonnements). */
  systemContext: () => RequestContext;
}

/** Services de M3. */
export interface M3Services {
  strategies: StrategyService;
}

/** Construit les services de M3. */
export function createM3Services(deps: M3ServicesDeps): M3Services {
  const { platform, store } = deps;
  const strategies = new StrategyService(platform, store);
  return { strategies };
}
