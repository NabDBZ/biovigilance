/**
 * `@biovigil/testing` — simulacres en mémoire des services de M0 (M0 §7.1.13 ; lots M0-07 et
 * M0-08). Données synthétiques seulement. Le module Nest est dans `@biovigil/testing/nest` et la
 * suite de tests de contrat de plateforme dans `@biovigil/testing/contract-tests/platform`.
 *
 * @packageDocumentation
 */
export * from './core/clock.js';
export * from './core/ids.js';
export * from './core/jcs.js';
export * from './core/json-paths.js';
export * from './core/transactions.js';
export * from './core/context.js';
export * from './core/entity-types.js';
export * from './core/tokens.js';
export * from './core/create-core.js';
export * from './audit/in-memory-audit.js';
export * from './events/in-memory-bus.js';
export * from './authz/catalog.js';
export * from './authz/in-memory-authz.js';
export * from './storage/in-memory-object-store.js';
export * from './pii/fake-pii-crypto.js';
export * from './pii/transfer-guard.js';
export * from './settings/defaults.js';
export * from './settings/in-memory-settings.js';
export * from './referentials/synthetic-seed.js';
export * from './referentials/in-memory-referentials.js';

// Simulacres métier (lot M0-08) : `export * from './business.js';` sera ajouté à la
// réconciliation des branches M0-07 et M0-08 (le fichier n'existe pas sur cette branche).
