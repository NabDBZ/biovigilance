/**
 * `@biovigil/contracts/m1` — contrats de M1, cas individuels (ICSR) et E2B(R3) (lot M1-01) :
 * énumérations, DTO d'API (`/api/v1/m1/...`), catalogue des routes, permissions, indicateurs de
 * configuration, événements `icsr.*`, règles d'échéance `M1_*` et manifeste du module.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './pii.js';
export * from './intake.js';
export * from './case.js';
export * from './workflow.js';
export * from './reporting.js';
export * from './workspace.js';
export * from './permissions.js';
export * from './routes.js';
export * from './manifest.js';
export * from '../events/m1/index.js';
export * from '../deadlines/m1.js';
