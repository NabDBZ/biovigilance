/**
 * `@biovigil/audit` — piste d'audit chaînée par hachage (M0 §5.1, §7.1.4, §12).
 *
 * - M0-17 : écriture dans la transaction métier (`AuditRecorder`, `record/`) ;
 * - M0-19 : consultation (`query/`), vérification de la chaîne (`verify/`), ancrage WORM et tâches
 *   planifiées (`anchor/`), service complet `PostgresAuditService`, gestionnaires REST (`api/`) ;
 *   module Nest dans `@biovigil/audit/nest`.
 *
 * @packageDocumentation
 */
export * from './record/canonical.js';
export * from './record/entity-types.js';
export * from './record/recorder.js';
export * from './query/rows.js';
export * from './query/reader.js';
export * from './query/export.js';
export * from './verify/verifier.js';
export * from './anchor/anchorer.js';
export * from './anchor/jobs.js';
export * from './service.js';
export * from './api/handlers.js';
