/**
 * Services de M8 : assemblage commun à la fabrique de production (`modules/m8.ts`) et au banc
 * d'essai.
 *
 * @packageDocumentation
 */
import type { M8Platform } from './common/platform.js';
import { DefinitionService } from './definitions/definition.service.js';
import { ExecReportService } from './exec-report/exec-report.service.js';
import { ExportsService } from './exports/exports.service.js';
import { QueryService } from './query/query.service.js';
import { SnapshotService } from './snapshots/snapshot.service.js';
import type { M8Store } from './store/store.js';

/** Services de M8. */
export interface M8Services {
  query: QueryService;
  definitions: DefinitionService;
  exports: ExportsService;
  snapshots: SnapshotService;
  execReports: ExecReportService;
}

/** Entrées de l'assemblage. */
export interface M8ServicesInput {
  platform: M8Platform;
  store: M8Store;
}

/** Construit les services de M8. */
export function createM8Services(input: M8ServicesInput): M8Services {
  const query = new QueryService(input.platform, input.store);
  const definitions = new DefinitionService(input.platform, input.store);
  const exports = new ExportsService(input.platform, input.store, query);
  const snapshots = new SnapshotService(input.platform, input.store, query);
  const execReports = new ExecReportService(input.platform, input.store, query, snapshots);
  return { query, definitions, exports, snapshots, execReports };
}
