/**
 * Authentification OIDC dans l'API (lot M0-11) : fournisseur d'identité (Entra ID en mode
 * `entra-id`, ou fournisseur injecté, ex. émetteur de développement), service de connexion,
 * authentificateur de session, contrôleurs `/auth/*` et `/me`.
 *
 * @packageDocumentation
 */
import type { Provider, Type } from '@nestjs/common';
import type { AuditService, EventBus, SettingsService } from '@biovigil/contracts';
import type { PrismaAuthzService } from '@biovigil/identity/authz';
import {
  InMemorySessionStore,
  OidcLoginService,
  createEntraIdProvider,
  type IdentityProvider,
  type OidcLoginOptions,
  type SessionStore,
} from '@biovigil/identity/oidc';
import {
  InMemoryLoginLockout,
  RedisLoginLockout,
  RedisSessionStore,
  sessionPolicyOptions,
  type LockoutRedisClient,
  type SessionRedisClient,
} from '@biovigil/identity/session';
import {
  ServiceAccountAuthenticator,
  ServiceAccountService,
  ServiceTokenVerifier,
} from '@biovigil/identity/service-accounts';
import type { PermissionCatalogLike } from '@biovigil/identity/authz';
import type { JWTVerifyGetKey } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { secureCookies, type ApiConfig } from '../core.module/config.js';
import { AuthController } from './auth.controller.js';
import { MeController } from './me.controller.js';
import { SessionAuthenticator } from './session.authenticator.js';
import { AUTH_OPTIONS, DATABASE_CLIENT, OIDC_LOGIN_SERVICE } from './tokens.js';

export * from './cookies.js';
export * from './tokens.js';
export { AuthController } from './auth.controller.js';
export { MeController } from './me.controller.js';
export { SessionAuthenticator } from './session.authenticator.js';

/** Options d'authentification passées à `CoreModule`. */
export interface AuthModuleOptions {
  /** Fournisseur d'identité (défaut : Entra ID en mode `entra-id`). */
  identityProvider?: IdentityProvider;
  sessions?: SessionStore;
  /**
   * Client Redis (lot M0-12) : sessions (`RedisSessionStore`) et verrouillage des connexions
   * (`RedisLoginLockout`) partagés entre instances. Sans Redis : en mémoire (un seul processus).
   */
  redis?: SessionRedisClient & LockoutRedisClient;
  /** Options de session (rotation, inactivité) ; prioritaires sur la politique de M0-12. */
  login?: Partial<OidcLoginOptions>;
  /**
   * Comptes de service (lot M0-15) : jetons `client_credentials` de l'émetteur, pour l'audience de
   * l'API. Par défaut : `SERVICE_ACCOUNT_ISSUER` et `SERVICE_ACCOUNT_AUDIENCE`.
   */
  serviceAccounts?: { issuer: string; audience: string; jwks?: JWTVerifyGetKey };
}

/** Dépendances. */
export interface AuthDependencies {
  config: ApiConfig;
  db: PrismaClient;
  authz: PrismaAuthzService;
  audit?: AuditService;
  events?: EventBus;
  /** Paramètres (`session.idle_timeout_minutes` ; valeur prudente de 15 min sinon). */
  settings?: Pick<SettingsService, 'get'>;
  now?: () => Date;
}

/** Fournisseur d'identité selon la configuration (P-05 : Entra ID non testé contre un vrai locataire). */
export function identityProviderFromConfig(config: ApiConfig): IdentityProvider | undefined {
  if (config.OIDC_MODE !== 'entra-id' || !config.ENTRA_TENANT_ID || !config.OIDC_CLIENT_ID) {
    return undefined;
  }
  return createEntraIdProvider({
    tenantId: config.ENTRA_TENANT_ID,
    clientId: config.OIDC_CLIENT_ID,
    ...(config.OIDC_CLIENT_SECRET ? { clientSecret: config.OIDC_CLIENT_SECRET } : {}),
    ...(config.ENTRA_MFA_AUTH_CONTEXT ? { mfaAuthContext: config.ENTRA_MFA_AUTH_CONTEXT } : {}),
  });
}

/** Composants de l'authentification ; vide si aucun fournisseur d'identité n'est configuré. */
export function authComponents(
  deps: AuthDependencies,
  options: AuthModuleOptions = {},
): {
  controllers: Type[];
  providers: Provider[];
  authenticator?: SessionAuthenticator;
  login?: OidcLoginService;
} {
  const base = {
    controllers: [MeController] as Type[],
    providers: [{ provide: DATABASE_CLIENT, useValue: deps.db }] as Provider[],
  };
  const provider = options.identityProvider ?? identityProviderFromConfig(deps.config);
  if (!provider) return base;
  const redirectUri =
    deps.config.OIDC_REDIRECT_URI ??
    `http://${deps.config.API_HOST}:${deps.config.API_PORT}/api/v1/m0/auth/callback`;
  // Politique de session de M0-12 (REQ-M0-009, REQ-M0-014, REQ-M0-015) : MFA obligatoire,
  // inactivité paramétrable (15 min par défaut), verrouillage après 5 échecs en 15 min.
  const policy = sessionPolicyOptions({
    ...(deps.settings ? { settings: deps.settings } : {}),
    lockout: options.redis
      ? new RedisLoginLockout(options.redis, deps.now ? { now: deps.now } : {})
      : new InMemoryLoginLockout({}, deps.now),
  });
  const sessions =
    options.sessions ??
    (options.redis
      ? new RedisSessionStore(options.redis, deps.now ? { now: deps.now } : {})
      : new InMemorySessionStore(deps.now));
  const login = new OidcLoginService({
    db: deps.db,
    provider,
    sessions,
    authz: deps.authz,
    ...(deps.audit ? { audit: deps.audit } : {}),
    ...(deps.events ? { events: deps.events } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    options: {
      redirectUri,
      ...(deps.config.AUTH_EVENT_HMAC_KEY
        ? { subjectHashKey: deps.config.AUTH_EVENT_HMAC_KEY }
        : {}),
      ...policy,
      ...options.login,
    },
  });
  const secure = secureCookies(deps.config);
  return {
    controllers: [...base.controllers, AuthController],
    providers: [
      ...base.providers,
      { provide: OIDC_LOGIN_SERVICE, useValue: login },
      {
        provide: AUTH_OPTIONS,
        useValue: { webBaseUrl: deps.config.WEB_BASE_URL, secureCookies: secure },
      },
    ],
    authenticator: new SessionAuthenticator(login, secure),
    login,
  };
}

/**
 * Authentificateur des comptes de service (lot M0-15 ; M0 §4.2), ou `undefined` s'il n'est pas
 * configuré. Il exige l'audit et le bus (le service des comptes les utilise pour ses écritures).
 */
export function serviceAccountAuthenticator(
  deps: AuthDependencies & { catalog: PermissionCatalogLike },
  options: AuthModuleOptions = {},
): ServiceAccountAuthenticator | undefined {
  const cfg =
    options.serviceAccounts ??
    (deps.config.SERVICE_ACCOUNT_ISSUER && deps.config.SERVICE_ACCOUNT_AUDIENCE
      ? {
          issuer: deps.config.SERVICE_ACCOUNT_ISSUER,
          audience: deps.config.SERVICE_ACCOUNT_AUDIENCE,
        }
      : undefined);
  if (!cfg || !deps.audit || !deps.events) return undefined;
  const accounts = new ServiceAccountService({
    db: deps.db,
    authz: deps.authz,
    audit: deps.audit,
    events: deps.events,
    catalog: deps.catalog,
    ...(deps.now ? { now: deps.now } : {}),
  });
  return new ServiceAccountAuthenticator({
    verifier: new ServiceTokenVerifier({
      issuer: cfg.issuer,
      audience: cfg.audience,
      ...(cfg.jwks ? { jwks: cfg.jwks } : {}),
      ...(deps.now ? { now: deps.now } : {}),
    }),
    accounts,
    db: deps.db,
    issuer: cfg.issuer,
    ...(deps.config.AUTH_EVENT_HMAC_KEY ? { subjectHashKey: deps.config.AUTH_EVENT_HMAC_KEY } : {}),
    ...(deps.now ? { now: deps.now } : {}),
  });
}
