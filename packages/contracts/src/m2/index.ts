/**
 * `@biovigil/contracts/m2` — contrats de M2, rapports périodiques et signaux (lot M2-02) :
 * énumérations, DTO d'API (`/api/v1/m2/...`), catalogue des routes, permissions, indicateurs de
 * configuration, API consommées (dont l'API agrégée de M1, DC-M2-03), événements `safety.*`,
 * règles d'échéance `M2_*` avec les calculs du §6 et manifeste du module.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './schemas.js';
export * from './permissions.js';
export * from './routes.js';
export * from './consumed.js';
export * from './manifest.js';
export * from '../events/m2.js';
export * from '../deadlines/m2.js';
