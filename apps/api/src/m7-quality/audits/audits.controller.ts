/**
 * Endpoints `/api/v1/m7/audits` et `/audits/:id/findings` (§7) : aucune suppression.
 *
 * @packageDocumentation
 */
import { crudController, subController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';

const perms = { read: 'm7.validation.read', write: 'm7.audit.manage' };

/** Contrôleur `/audits`. */
export const AuditsController = crudController('audits', M7_TOKENS.audits, perms);

/** Contrôleur `/audits/:id/findings`. */
export const AuditFindingsController = subController(
  'audits',
  'findings',
  M7_TOKENS.audits,
  'findings',
  perms,
);
