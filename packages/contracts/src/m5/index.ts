/**
 * `@biovigil/contracts/m5` — contrats de M5, veille et homologations (lot M5-02, CR-M5-01 à
 * CR-M5-04) : énumérations, DTO d'API (`/api/v1/m5/...`), routes, permissions, indicateurs,
 * événements `homologation.*` et `regwatch.*`, règles d'échéance `M5_*` et manifeste du module.
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './schemas.js';
export * from './permissions.js';
export * from './routes.js';
export * from './manifest.js';
export * from './commands.js';
export * from '../events/m5/index.js';
export * from '../deadlines/m5.js';
