/**
 * Endpoints `/api/v1/m7/suppliers` (§7) : liste, création, lecture, modification (aucune
 * suppression).
 *
 * @packageDocumentation
 */
import { crudController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';

/** Contrôleur `/suppliers`. */
export const SuppliersController = crudController('suppliers', M7_TOKENS.suppliers, {
  read: 'm7.validation.read',
  write: 'm7.supplier.manage',
});
