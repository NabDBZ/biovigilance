/**
 * Jetons d'injection Nest des services de M0. Valeurs textuelles : elles doivent être identiques
 * à celles de `apps/api` (`m0-core/core.module/tokens.ts`) tant que les contrats n'exportent pas
 * ces jetons (demande de contrat `2026-11-28-m0-jetons-injection.md`).
 *
 * @packageDocumentation
 */

/** Jetons d'injection des services transverses de M0. */
export const CORE_SERVICE_TOKENS = {
  audit: 'biovigil:AuditService',
  events: 'biovigil:EventBus',
  authz: 'biovigil:AuthzService',
  storage: 'biovigil:ObjectStore',
  pii: 'biovigil:PiiCrypto',
  transferGuard: 'biovigil:TransferGuard',
  settings: 'biovigil:SettingsService',
  referentials: 'biovigil:ReferentialService',
} as const;

/** Jeton du cœur en mémoire complet (`InMemoryCore`), pour les tests. */
export const IN_MEMORY_CORE_TOKEN = 'biovigil:testing:InMemoryCore';
