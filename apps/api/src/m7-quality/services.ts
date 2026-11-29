/**
 * Services de M7, construits sur la même plateforme et le même dépôt (module Nest, banc d'essai,
 * consommateurs d'événements du travailleur).
 *
 * @packageDocumentation
 */
import { CapaService } from './capa/capa.service.js';
import { ChangesService } from './changes/changes.service.js';
import type { M7Platform } from './common/platform.js';
import { DeviationsService } from './deviations/deviations.service.js';
import { ValidationService } from './releases/validation.service.js';
import type { M7Store } from './store/store.js';

/** Services de M7. */
export interface M7Services {
  validation: ValidationService;
  changes: ChangesService;
  deviations: DeviationsService;
  capas: CapaService;
}

/** Clés des services (une par jeton de {@link M7_TOKENS}). */
export const M7_SERVICE_KEYS = [
  'validation',
  'changes',
  'deviations',
  'capas',
] as const satisfies readonly (keyof M7Services)[];

/** Construit les services de M7. */
export function createM7Services(p: M7Platform, store: M7Store): M7Services {
  const validation = new ValidationService(p, store);
  const changes = new ChangesService(p, store);
  const deviations = new DeviationsService(p, store);
  const capas = new CapaService(p, store);
  return { validation, changes, deviations, capas };
}
