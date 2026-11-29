/**
 * Suite de tests de contrat métier (`@biovigil/testing/contract-tests/business`, lot M0-08) :
 * une fonction par service, qui reçoit une implémentation (simulacre en mémoire ou
 * implémentation réelle de la vague 1 : M0-27, M0-29, M0-45 à M0-48…) par sa fabrique de
 * configuration, et l'exerce avec Vitest.
 *
 * ```ts
 * import { deadlineServiceContract } from '@biovigil/testing/contract-tests/business';
 * deadlineServiceContract('DeadlineService (Prisma)', async () => maConfiguration());
 * ```
 *
 * Dépendance pair : `vitest`.
 *
 * @packageDocumentation
 */
import {
  documentServiceContract,
  esignServiceContract,
  type DocumentsEsignSetup,
} from './documents-esign.contract.js';
import {
  exportServiceContract,
  importServiceContract,
  type ExportSetup,
  type ImportSetup,
} from './exports-imports.contract.js';
import { deadlineServiceContract, type DeadlineSetup } from './deadlines.contract.js';
import {
  notificationServiceContract,
  searchServiceContract,
  taskServiceContract,
  type NotificationSetup,
  type SearchSetup,
  type TaskSetup,
} from './tasks-search-notifications.contract.js';
import type { Setup } from './support.js';

export * from './support.js';
export * from './documents-esign.contract.js';
export * from './exports-imports.contract.js';
export * from './deadlines.contract.js';
export * from './tasks-search-notifications.contract.js';

/** Fabriques de configuration de toute la suite métier (une par service ; toutes facultatives). */
export interface BusinessContractSetups {
  documentsEsign?: Setup<DocumentsEsignSetup>;
  exports?: Setup<ExportSetup>;
  imports?: Setup<ImportSetup>;
  deadlines?: Setup<DeadlineSetup>;
  tasks?: Setup<TaskSetup>;
  search?: Setup<SearchSetup>;
  notifications?: Setup<NotificationSetup>;
}

/** Exécute la suite de contrat métier pour les services fournis. */
export function describeBusinessContract(name: string, setups: BusinessContractSetups): void {
  if (setups.documentsEsign) {
    documentServiceContract(name, setups.documentsEsign);
    esignServiceContract(name, setups.documentsEsign);
  }
  if (setups.exports) exportServiceContract(name, setups.exports);
  if (setups.imports) importServiceContract(name, setups.imports);
  if (setups.deadlines) deadlineServiceContract(name, setups.deadlines);
  if (setups.tasks) taskServiceContract(name, setups.tasks);
  if (setups.search) searchServiceContract(name, setups.search);
  if (setups.notifications) notificationServiceContract(name, setups.notifications);
}
