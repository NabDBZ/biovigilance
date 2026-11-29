/**
 * Fournisseur d'identité OIDC (M0 §7.2, §11 ; lot M0-11) : code d'autorisation + PKCE (S256),
 * vérification du jeton d'identité (signature JWKS, `iss`, `aud`, `exp`, `nonce`), extraction du
 * contexte d'authentification (`auth_time`, `amr`, `acrs`) pour la MFA à la connexion et pour la
 * réauthentification de signature (M0-25, QO-51).
 *
 * @packageDocumentation
 */

/** Objet de la demande d'autorisation. */
export type AuthorizationPurpose = 'login' | 'reauth';

/** Paramètres d'une demande d'autorisation. */
export interface AuthorizationRequestInput {
  redirectUri: string;
  purpose: AuthorizationPurpose;
  /**
   * Réauthentification complète (`prompt=login`, `max_age=0`) : obligatoire pour `reauth`
   * (signature électronique, M0 P3).
   */
  forceLogin?: boolean;
  /** Indice de connexion (identifiant de l'utilisateur attendu, sans PII si possible). */
  loginHint?: string;
}

/** Demande d'autorisation préparée (les secrets restent côté serveur). */
export interface AuthorizationRequest {
  url: string;
  state: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  purpose: AuthorizationPurpose;
  createdAt: Date;
}

/** Identité vérifiée issue du jeton d'identité. */
export interface VerifiedIdentity {
  issuer: string;
  /** Identifiant stable de l'utilisateur chez l'IdP (`oid` pour Entra ID, sinon `sub`). */
  subject: string;
  /** Locataire (`tid` d'Entra ID), s'il existe. */
  tenantId?: string;
  email?: string;
  displayName?: string;
  /** Instant de l'authentification de l'utilisateur à l'IdP (`auth_time`, ou `iat` à défaut). */
  authTime: Date;
  /** Vrai si `auth_time` était présent dans le jeton (exigé pour une réauthentification). */
  authTimeClaimed: boolean;
  /** Méthodes d'authentification (`amr`). */
  amr: string[];
  /** Contextes d'authentification satisfaits (`acrs`, Entra ID). */
  acrs: string[];
  /** MFA prouvée selon la politique du fournisseur. */
  mfa: boolean;
  /** Identifiant de session de l'IdP (`sid`), pour la déconnexion. */
  idpSessionId?: string;
}

/** Échange du code d'autorisation. */
export interface CodeExchangeInput {
  code: string;
  request: AuthorizationRequest;
}

/** Fournisseur d'identité OIDC. */
export interface IdentityProvider {
  /** Nom technique (ex. `entra-id`, `dev-oidc`). */
  readonly name: string;
  /** Émetteur attendu (`iss`). */
  readonly issuer: string;
  /** Prépare une demande d'autorisation (état, nonce, vérificateur PKCE). */
  createAuthorizationRequest(input: AuthorizationRequestInput): Promise<AuthorizationRequest>;
  /** Échange le code et vérifie le jeton d'identité ; lève {@link OidcError} sinon. */
  exchangeCode(input: CodeExchangeInput): Promise<VerifiedIdentity>;
  /** URL de déconnexion de l'IdP (RP-initiated logout), si elle existe. */
  endSessionUrl(input: { postLogoutRedirectUri?: string }): Promise<string | undefined>;
}

/** Motifs d'échec OIDC (codes journalisés, sans PII). */
export const OIDC_ERROR_REASONS = [
  'discovery_failed',
  'token_exchange_failed',
  'id_token_missing',
  'id_token_invalid',
  'nonce_mismatch',
  'issuer_mismatch',
  'tenant_mismatch',
  'subject_missing',
  'state_invalid',
  'idp_error',
] as const;
/** Motif d'échec OIDC. */
export type OidcErrorReason = (typeof OIDC_ERROR_REASONS)[number];

/** Échec de l'authentification OIDC ; le message ne contient que le motif. */
export class OidcError extends Error {
  constructor(public readonly reason: OidcErrorReason) {
    super(`oidc:${reason}`);
    this.name = 'OidcError';
  }
}
