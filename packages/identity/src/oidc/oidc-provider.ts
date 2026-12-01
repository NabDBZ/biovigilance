/**
 * Fournisseur OIDC générique (découverte, code + PKCE S256, vérification JWKS du jeton
 * d'identité). L'adaptateur Entra ID ({@link entraIdProviderOptions}) et l'émetteur de
 * développement s'appuient dessus.
 *
 * @packageDocumentation
 */
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { codeChallengeS256, randomToken } from './pkce.js';
import {
  OidcError,
  type AuthorizationRequest,
  type AuthorizationRequestInput,
  type CodeExchangeInput,
  type IdentityProvider,
  type VerifiedIdentity,
} from './types.js';

/** Politique de preuve de la MFA. */
export interface MfaPolicy {
  /** Valeurs `amr` qui prouvent la MFA (défaut : `mfa`). */
  amrValues?: readonly string[];
  /**
   * Contexte d'authentification exigé (`acrs` d'Entra ID, ex. `c1`) ; s'il est défini, il est
   * accepté comme preuve de MFA (Q-03 : claim à confirmer).
   */
  authContextClassRef?: string;
}

/** Options du fournisseur. */
export interface OidcProviderOptions {
  name: string;
  /** Émetteur (`iss`) ; la découverte est lue à `<issuer>/.well-known/openid-configuration`. */
  issuer: string;
  clientId: string;
  /** Secret du client confidentiel (`client_secret_post`), lu par `@biovigil/config`. */
  clientSecret?: string;
  scopes?: readonly string[];
  /** Revendication de l'identifiant stable (défaut `sub` ; Entra ID : `oid`). */
  subjectClaim?: string;
  /** Locataire attendu (`tid`), s'il y a lieu. */
  expectedTenantId?: string;
  mfa?: MfaPolicy;
  /** Algorithmes de signature acceptés (défaut : RS256, ES256, PS256). */
  algorithms?: readonly string[];
  /** Tolérance d'horloge en secondes (défaut 60). */
  clockToleranceSeconds?: number;
  now?: () => Date;
  fetch?: typeof fetch;
  /** Paramètres supplémentaires de la demande d'autorisation (ex. `claims` d'Entra ID). */
  extraAuthorizationParams?: (input: AuthorizationRequestInput) => Record<string, string>;
}

/** Document de découverte (champs utilisés). */
interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

/** Refuse un point de terminaison non HTTPS, sauf en boucle locale (développement). */
export function assertSecureUrl(raw: string): URL {
  const url = new URL(raw);
  const loopback =
    url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new OidcError('discovery_failed');
  }
  return url;
}

function stringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Fournisseur OIDC générique. */
export class OidcIdentityProvider implements IdentityProvider {
  readonly name: string;
  readonly issuer: string;
  private discovery?: Promise<Discovery>;
  private jwks?: JWTVerifyGetKey;
  private readonly now: () => Date;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: OidcProviderOptions) {
    this.name = options.name;
    this.issuer = options.issuer;
    this.now = options.now ?? (() => new Date());
    this.fetchImpl = options.fetch ?? fetch;
    assertSecureUrl(options.issuer);
  }

  private async metadata(): Promise<Discovery> {
    this.discovery ??= (async () => {
      const url = `${this.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;
      const res = await this.fetchImpl(url, { headers: { accept: 'application/json' } }).catch(
        () => {
          throw new OidcError('discovery_failed');
        },
      );
      if (!res.ok) throw new OidcError('discovery_failed');
      const d = (await res.json()) as Partial<Discovery>;
      if (d.issuer !== this.issuer) throw new OidcError('issuer_mismatch');
      for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const) {
        if (typeof d[k] !== 'string') throw new OidcError('discovery_failed');
        assertSecureUrl(d[k]);
      }
      return d as Discovery;
    })();
    try {
      return await this.discovery;
    } catch (e) {
      this.discovery = undefined;
      throw e;
    }
  }

  async createAuthorizationRequest(
    input: AuthorizationRequestInput,
  ): Promise<AuthorizationRequest> {
    const meta = await this.metadata();
    const state = randomToken();
    const nonce = randomToken();
    const codeVerifier = randomToken(48);
    const url = new URL(meta.authorization_endpoint);
    const params: Record<string, string> = {
      response_type: 'code',
      client_id: this.options.clientId,
      redirect_uri: input.redirectUri,
      scope: (this.options.scopes ?? ['openid', 'profile', 'email']).join(' '),
      state,
      nonce,
      code_challenge: codeChallengeS256(codeVerifier),
      code_challenge_method: 'S256',
      response_mode: 'query',
      ...(input.forceLogin || input.purpose === 'reauth' ? { prompt: 'login', max_age: '0' } : {}),
      ...(input.loginHint ? { login_hint: input.loginHint } : {}),
      ...(this.options.extraAuthorizationParams?.(input) ?? {}),
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return {
      url: url.toString(),
      state,
      nonce,
      codeVerifier,
      redirectUri: input.redirectUri,
      purpose: input.purpose,
      createdAt: this.now(),
    };
  }

  async exchangeCode({ code, request }: CodeExchangeInput): Promise<VerifiedIdentity> {
    const meta = await this.metadata();
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: request.redirectUri,
      client_id: this.options.clientId,
      code_verifier: request.codeVerifier,
      ...(this.options.clientSecret ? { client_secret: this.options.clientSecret } : {}),
    });
    const res = await this.fetchImpl(meta.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    }).catch(() => {
      throw new OidcError('token_exchange_failed');
    });
    if (!res.ok) throw new OidcError('token_exchange_failed');
    const tokens = (await res.json().catch(() => ({}))) as { id_token?: unknown };
    if (typeof tokens.id_token !== 'string') throw new OidcError('id_token_missing');
    return this.verifyIdToken(tokens.id_token, request.nonce);
  }

  /** Vérifie un jeton d'identité (signature, émetteur, audience, expiration, nonce, locataire). */
  async verifyIdToken(idToken: string, expectedNonce: string): Promise<VerifiedIdentity> {
    const meta = await this.metadata();
    this.jwks ??= createRemoteJWKSet(new URL(meta.jwks_uri));
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, this.jwks, {
        issuer: this.issuer,
        audience: this.options.clientId,
        algorithms: [...(this.options.algorithms ?? ['RS256', 'ES256', 'PS256'])],
        clockTolerance: this.options.clockToleranceSeconds ?? 60,
        currentDate: this.now(),
        requiredClaims: ['exp', 'iat', 'sub'],
      }));
    } catch {
      throw new OidcError('id_token_invalid');
    }
    if (payload.nonce !== expectedNonce) throw new OidcError('nonce_mismatch');
    const tid = typeof payload.tid === 'string' ? payload.tid : undefined;
    if (this.options.expectedTenantId && tid !== this.options.expectedTenantId) {
      throw new OidcError('tenant_mismatch');
    }
    const subject = payload[this.options.subjectClaim ?? 'sub'];
    if (typeof subject !== 'string' || subject.length === 0) throw new OidcError('subject_missing');
    const amr = stringArray(payload.amr);
    const acrs = stringArray(payload.acrs);
    const mfaValues = this.options.mfa?.amrValues ?? ['mfa'];
    const context = this.options.mfa?.authContextClassRef;
    const mfa = amr.some((v) => mfaValues.includes(v)) || (!!context && acrs.includes(context));
    const authTimeClaimed = typeof payload.auth_time === 'number';
    const authTime = new Date(
      ((authTimeClaimed ? payload.auth_time : payload.iat) as number) * 1000,
    );
    const email =
      typeof payload.email === 'string'
        ? payload.email
        : typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : undefined;
    return {
      issuer: this.issuer,
      subject,
      ...(tid ? { tenantId: tid } : {}),
      ...(email ? { email } : {}),
      ...(typeof payload.name === 'string' ? { displayName: payload.name } : {}),
      authTime,
      authTimeClaimed,
      amr,
      acrs,
      mfa,
      ...(typeof payload.sid === 'string' ? { idpSessionId: payload.sid } : {}),
    };
  }

  async endSessionUrl({ postLogoutRedirectUri }: { postLogoutRedirectUri?: string }) {
    const meta = await this.metadata();
    if (!meta.end_session_endpoint) return undefined;
    const url = new URL(meta.end_session_endpoint);
    url.searchParams.set('client_id', this.options.clientId);
    if (postLogoutRedirectUri)
      url.searchParams.set('post_logout_redirect_uri', postLogoutRedirectUri);
    return url.toString();
  }
}

/** Configuration de l'adaptateur Entra ID (P-05 : non testé contre un vrai locataire). */
export interface EntraIdConfig {
  tenantId: string;
  clientId: string;
  clientSecret?: string;
  /** Contexte d'authentification d'accès conditionnel qui impose la MFA (ex. `c1`), Q-03. */
  mfaAuthContext?: string;
  /** Hôte d'autorité (défaut `login.microsoftonline.com`). */
  authorityHost?: string;
  now?: () => Date;
  fetch?: typeof fetch;
}

/**
 * Options OIDC d'Entra ID : émetteur v2.0 du locataire, identifiant stable `oid` (Q-03 : `oid`
 * plutôt que `sub`, à confirmer), contrôle du `tid`, MFA par `amr=mfa` ou par le contexte
 * d'authentification demandé (`claims` → `acrs`).
 */
export function entraIdProviderOptions(config: EntraIdConfig): OidcProviderOptions {
  if (!/^[0-9a-f-]{36}$/i.test(config.tenantId)) throw new Error('ENTRA_TENANT_ID invalide');
  const host = config.authorityHost ?? 'login.microsoftonline.com';
  const context = config.mfaAuthContext;
  return {
    name: 'entra-id',
    issuer: `https://${host}/${config.tenantId}/v2.0`,
    clientId: config.clientId,
    ...(config.clientSecret ? { clientSecret: config.clientSecret } : {}),
    scopes: ['openid', 'profile', 'email'],
    subjectClaim: 'oid',
    expectedTenantId: config.tenantId,
    mfa: { amrValues: ['mfa'], ...(context ? { authContextClassRef: context } : {}) },
    algorithms: ['RS256'],
    ...(config.now ? { now: config.now } : {}),
    ...(config.fetch ? { fetch: config.fetch } : {}),
    // Demande explicite du contexte d'authentification (MFA) à chaque connexion et réauthentification.
    ...(context
      ? {
          extraAuthorizationParams: () => ({
            claims: JSON.stringify({ id_token: { acrs: { essential: true, value: context } } }),
          }),
        }
      : {}),
  };
}

/** Adaptateur Entra ID. */
export function createEntraIdProvider(config: EntraIdConfig): OidcIdentityProvider {
  return new OidcIdentityProvider(entraIdProviderOptions(config));
}
