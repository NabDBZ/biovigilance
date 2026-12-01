/**
 * Endpoints `/api/v1/m7/qualifications` (§7) : liste, création, lecture, modification (aucune
 * suppression).
 *
 * @packageDocumentation
 */
import { crudController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';

/** Contrôleur `/qualifications`. */
export const PersonnelController = crudController('qualifications', M7_TOKENS.personnel, {
  read: 'm7.validation.read',
  write: 'm7.supplier.manage',
});
