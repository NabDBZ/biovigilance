/**
 * `@biovigil/identity/oidc` — connexion OIDC (code + PKCE) derrière l'interface
 * `IdentityProvider` : fournisseur générique, adaptateur Entra ID (P-05 : configuré, non testé
 * contre un vrai locataire), émetteur de développement en processus, sessions, journal des
 * connexions, preuve de réauthentification MFA pour la signature (lot M0-11).
 *
 * @packageDocumentation
 */
export * from './auth-events.js';
export * from './dev-issuer.js';
export * from './login-service.js';
export * from './oidc-provider.js';
export * from './pkce.js';
export * from './reauth.js';
export * from './session-store.js';
export * from './types.js';
