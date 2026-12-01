/**
 * Endpoints des tests manuels (`/api/v1/m7/manual-tests/executions`, §7).
 *
 * @packageDocumentation
 */
import { crudController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';

/** `/manual-tests/executions` (la revue par `PATCH` est contrôlée par le service). */
export const ManualTestsController = crudController(
  'manual-tests/executions',
  M7_TOKENS.manualTests,
  {
    read: 'm7.validation.read',
    write: 'session',
  },
);
