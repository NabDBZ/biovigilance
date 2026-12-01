/**
 * Jetons d'injection de la coquille API. Les jetons des services transverses sont ceux des
 * contrats (`CORE_SERVICE_TOKENS`, `@biovigil/contracts` 0.3.0) ; `AUTHZ_SERVICE_TOKEN` de
 * `@biovigil/identity/guard` a la même valeur que `CORE_SERVICE_TOKENS.authz` (test de l'API).
 *
 * @packageDocumentation
 */
export { CORE_SERVICE_TOKENS } from '@biovigil/contracts';

/** Options de `CoreModule.forRoot`. */
export const CORE_MODULE_OPTIONS = 'biovigil:api:CoreModuleOptions';

/** Authentificateur des requêtes (bouchon OIDC de dev, puis Entra ID au lot M0-11). */
export const AUTHENTICATOR = 'biovigil:api:Authenticator';
