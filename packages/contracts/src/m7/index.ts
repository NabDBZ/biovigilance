/**
 * `@biovigil/contracts/m7` — contrats de M7, qualité et validation (lot M7-04, DC-M7-01 à 06) :
 * énumérations, DTO d'API (`/api/v1/m7/...`), routes, permissions, indicateurs, événements des
 * préfixes `validation`, `quality`, `training`, `inspection`, `privacy` et `continuity`, règles
 * d'échéance `M7_*`, barrières de mise en production et manifeste du module.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './schemas.js';
export * from './permissions.js';
export * from './routes.js';
export * from './manifest.js';
export * from '../events/m7/index.js';
export * from '../deadlines/m7.js';
export * from './sop-catalogue.js';
