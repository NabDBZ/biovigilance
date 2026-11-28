/**
 * `@biovigil/audit` — piste d'audit chaînée par hachage (M0 §5.1, §7.1.4, §12).
 *
 * - M0-17 : écriture dans la transaction métier (`AuditRecorder`, `record/`) ;
 * - M0-19 : consultation, vérification de la chaîne et ancrage WORM (`query/`, `verify/`,
 *   `anchor/`) et service complet `PostgresAuditService`.
 *
 * @packageDocumentation
 */
export * from './record/canonical.js';
export * from './record/entity-types.js';
export * from './record/recorder.js';
