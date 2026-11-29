/**
 * Endpoints de l'inventaire (`/api/v1/m7/systems`, `/systems/:id/risk-assessments`, §7).
 *
 * @packageDocumentation
 */
import { crudController, subController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';

/** `/systems`. */
export const SystemsController = crudController('systems', M7_TOKENS.systems, {
  read: 'm7.validation.read',
  write: 'm7.system.manage',
});

/** `/systems/:id/risk-assessments`. */
export const RiskAssessmentsController = subController(
  'systems',
  'risk-assessments',
  M7_TOKENS.systems,
  'risks',
  { read: 'm7.validation.read', write: 'm7.risk_assessment.manage' },
);
