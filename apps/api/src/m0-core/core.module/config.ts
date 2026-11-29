/**
 * Configuration de l'API (`@biovigil/config` : aucune valeur secrète dans le code ; le bouchon
 * OIDC est refusé en production par `assertProductionSafety`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { baseEnvSchema, loadConfig } from '@biovigil/config';
import { z } from 'zod';

/** Variables d'environnement de l'API. */
export const apiEnvSchema = baseEnvSchema
  .extend({
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    /** Empreinte du commit déployé (inventaire `/system/info`). */
    APP_COMMIT_SHA: z
      .string()
      .regex(/^[0-9a-f]{7,40}$/)
      .optional(),
    /** Origine de l'application web (redirections après connexion). */
    WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
    /** URL de retour OIDC enregistrée auprès de l'IdP (`…/api/v1/m0/auth/callback`). */
    OIDC_REDIRECT_URI: z.string().url().optional(),
    /** Identifiant du client OIDC (application Entra ID). */
    OIDC_CLIENT_ID: z.string().min(1).optional(),
    /** Secret du client confidentiel (coffre de clés ; jamais dans le code). */
    OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    /** Locataire Entra ID de Biomed (P-05). */
    ENTRA_TENANT_ID: z.string().uuid().optional(),
    /** Contexte d'authentification d'accès conditionnel qui impose la MFA (Q-03, à confirmer). */
    ENTRA_MFA_AUTH_CONTEXT: z
      .string()
      .regex(/^c([1-9]|[1-9][0-9])$/)
      .optional(),
    /** Clé HMAC des identifiants inconnus du journal des connexions. */
    AUTH_EVENT_HMAC_KEY: z.string().min(32).optional(),
    /**
     * Page de retour de la réauthentification de signature (application web, enregistrée auprès
     * de l'IdP ; écran E9 de M0-35) ; défaut : `<WEB_BASE_URL>/fr/documents/sign/callback`.
     */
    ESIGN_REAUTH_REDIRECT_URI: z.string().url().optional(),
    /**
     * Origines admises en CORS avec témoins (application web servie sur une autre origine que
     * l'API, ex. `pnpm dev:all`), séparées par des virgules. Défaut : `WEB_BASE_URL` en
     * développement et en test ; aucune ailleurs (même origine derrière le mandataire inverse).
     */
    API_CORS_ORIGINS: z.string().optional(),
    /**
     * Émetteur OIDC de développement (`DevOidcIssuer`, `pnpm dev:all`) : connexion par session
     * avec des comptes synthétiques et MFA simulée. Refusé en production et en validation.
     */
    DEV_OIDC_ISSUER_URL: z.string().url().optional(),
    /** Émetteur des jetons `client_credentials` des comptes de service (lot M0-15). */
    SERVICE_ACCOUNT_ISSUER: z.string().url().optional(),
    /** Audience attendue de ces jetons (identifiant de l'API BioVigil chez l'IdP). */
    SERVICE_ACCOUNT_AUDIENCE: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (
      env.DEV_OIDC_ISSUER_URL &&
      (env.NODE_ENV === 'production' || env.NODE_ENV === 'validation')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DEV_OIDC_ISSUER_URL'],
        message: 'interdit',
      });
    }
    if (env.OIDC_MODE !== 'entra-id') return;
    for (const key of ['ENTRA_TENANT_ID', 'OIDC_CLIENT_ID', 'OIDC_REDIRECT_URI'] as const) {
      if (!env[key]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'requis' });
    }
  });

/** Configuration de l'API. */
export type ApiConfig = z.infer<typeof apiEnvSchema>;

/** Charge et valide la configuration (lève `ConfigError` sans révéler de valeur). */
export function loadApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return loadConfig(apiEnvSchema, env);
}

/** Cookies `Secure` (tout environnement sauf le développement et les tests en HTTP local). */
export function secureCookies(config: ApiConfig): boolean {
  return !isDevelopmentLike(config);
}

/** Vrai si les outils de développement (OpenAPI servi par l'API) sont permis. */
export function isDevelopmentLike(config: ApiConfig): boolean {
  return config.NODE_ENV === 'development' || config.NODE_ENV === 'test';
}

/**
 * Empreinte de la configuration **non secrète** (REQ-M0-003) : seules des valeurs sans secret
 * entrent dans le calcul (jamais `DATABASE_URL` ni `REDIS_URL`).
 */
export function configHash(config: ApiConfig): string {
  const safe = {
    NODE_ENV: config.NODE_ENV,
    APP_TIMEZONE_DISPLAY: config.APP_TIMEZONE_DISPLAY,
    DATA_REGION: config.DATA_REGION,
    OIDC_MODE: config.OIDC_MODE,
  };
  return createHash('sha256').update(JSON.stringify(safe)).digest('hex');
}

/** Origines admises en CORS (voir `API_CORS_ORIGINS`). */
export function corsOrigins(config: ApiConfig): string[] {
  const raw =
    config.API_CORS_ORIGINS ??
    (isDevelopmentLike(config) ? new URL(config.WEB_BASE_URL).origin : '');
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0)
    .map((o) => new URL(o).origin);
}
