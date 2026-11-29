/**
 * Services de M7, construits sur la même plateforme et le même dépôt (module Nest, banc d'essai,
 * consommateurs d'événements du travailleur).
 *
 * @packageDocumentation
 */
import { ChangesService } from './changes/changes.service.js';
import type { M7Platform } from './common/platform.js';
import { ValidationService } from './releases/validation.service.js';
import type { M7Store } from './store/store.js';

/** Services de M7. */
export interface M7Services {
  validation: ValidationService;
  changes: ChangesService;
}

/** Construit les services de M7. */
export function createM7Services(p: M7Platform, store: M7Store): M7Services {
  const validation = new ValidationService(p, store);
  const changes = new ChangesService(p, store);
  return { validation, changes };
}
