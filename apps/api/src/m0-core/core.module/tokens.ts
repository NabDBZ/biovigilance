/**
 * Jetons d'injection de la coquille API. Les jetons des services transverses ont les mêmes
 * valeurs que `@biovigil/testing` (`CORE_SERVICE_TOKENS`) et `@biovigil/identity/guard`
 * (`AUTHZ_SERVICE_TOKEN`), en attendant leur publication dans les contrats (demande
 * `2026-11-28-m0-jetons-injection`).
 *
 * @packageDocumentation
 */
import { AUTHZ_SERVICE_TOKEN } from '@biovigil/identity/guard';

/** Jetons d'injection des services transverses de M0. */
export const CORE_SERVICE_TOKENS = {
  audit: 'biovigil:AuditService',
  events: 'biovigil:EventBus',
  authz: AUTHZ_SERVICE_TOKEN,
  storage: 'biovigil:ObjectStore',
  pii: 'biovigil:PiiCrypto',
  transferGuard: 'biovigil:TransferGuard',
  settings: 'biovigil:SettingsService',
  referentials: 'biovigil:ReferentialService',
} as const;

/** Options de `CoreModule.forRoot`. */
export const CORE_MODULE_OPTIONS = 'biovigil:api:CoreModuleOptions';

/** Authentificateur des requêtes (bouchon OIDC de dev, puis Entra ID au lot M0-11). */
export const AUTHENTICATOR = 'biovigil:api:Authenticator';
