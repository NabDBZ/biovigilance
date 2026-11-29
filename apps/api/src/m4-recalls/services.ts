/**
 * Assemblage des services de domaine de M4 et branchement des abonnements aux événements des
 * autres modules (déclarés au manifeste, 04 §3.2 règle 3).
 *
 * @packageDocumentation
 */
import { ComplaintService } from './complaints/complaint.service.js';
import type { M4NumberAllocator } from './common/numbering.js';
import type { M4Platform } from './common/platform.js';
import { registerM4Subscriptions } from './subscriptions.js';
import type { M4Store } from './store/store.js';
import { HhaService } from './hha/hha.service.js';

/** Dépendances de l'assemblage. */
export interface M4ServiceDeps {
  platform: M4Platform;
  store: M4Store;
  numbers: M4NumberAllocator;
  /** Abonnements aux événements (défaut : branchés). */
  subscribe?: boolean;
}

/** Services de M4. */
export interface M4Services {
  complaints: ComplaintService;
  hha: HhaService;
}

/** Construit les services de M4. */
export function createM4Services(deps: M4ServiceDeps): M4Services {
  const { platform, store, numbers } = deps;
  const complaints = new ComplaintService(platform, store, numbers);
  const hha = new HhaService(platform, store, numbers, complaints);
  const services: M4Services = { complaints, hha };
  if (deps.subscribe !== false) registerM4Subscriptions(platform, store, services);
  return services;
}
