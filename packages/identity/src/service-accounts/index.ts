/**
 * `@biovigil/identity/service-accounts` — comptes de service (lot M0-15 ; M0 §4.2) : identifiants
 * clients OIDC (`client_credentials`), permissions techniques nominatives, `onBehalfOf`, rotation
 * des secrets par `@biovigil/config`. Un compte de service ne signe jamais (politique
 * `policies.core.service_accounts_never_sign` de l'autorisation et refus de `@biovigil/esign`).
 *
 * @packageDocumentation
 */
export * from './authenticator.js';
export * from './credentials.js';
export * from './permissions.js';
export * from './service.js';
