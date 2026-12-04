/**
 * `@biovigil/contracts` — contrats partagés de BioVigil (propriété de M0).
 *
 * Seule dépendance d'exécution : `zod`. La génération OpenAPI est dans le sous-chemin
 * `@biovigil/contracts/openapi`.
 *
 * @packageDocumentation
 */
export * from './common.js';
export * from './errors.js';
export * from './enums.js';
export * from './authz.js';
export * from './manifest.js';
export * from './audit.js';
export * from './esign.js';
export * from './deadlines.js';
export * from './documents.js';
export * from './tasks.js';
export * from './search.js';
export * from './notifications.js';
export * from './referentials.js';
export * from './settings.js';
export * from './storage.js';
export * from './security.js';
export * from './pii.js';
export * from './search-records.js';
export * from './submissions.js';
export * from './tokens.js';
export * from './deadlines/m0.js';
export * from './events/index.js';
export * from './registry/index.js';
export * from './registry/lint-manifest.js';
export * from './api/route.js';
/** Schémas et catalogue des endpoints REST de M0. */
export * as m0Api from './api/m0/index.js';
export * as m1 from './m1/index.js';
export * as m4 from './m4/index.js';
export * as m6 from './m6/index.js';
export * as m2 from './m2/index.js';
export * as m3 from './m3/index.js';
export * as m5 from './m5/index.js';
export * as m7 from './m7/index.js';
export * as aiSources from './ai/sources.js';
