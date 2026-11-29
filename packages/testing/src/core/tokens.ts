/**
 * Jetons d'injection Nest des services de M0 : réexport de `CORE_SERVICE_TOKENS` publié par
 * `@biovigil/contracts` 0.3.0 (demande `2026-11-28-m0-jetons-injection`).
 *
 * @packageDocumentation
 */
export { CORE_SERVICE_TOKENS } from '@biovigil/contracts';

/** Jeton du cœur en mémoire complet (`InMemoryCore`), pour les tests. */
export const IN_MEMORY_CORE_TOKEN = 'biovigil:testing:InMemoryCore';
