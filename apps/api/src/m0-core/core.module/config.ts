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
export const apiEnvSchema = baseEnvSchema.extend({
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** Empreinte du commit déployé (inventaire `/system/info`). */
  APP_COMMIT_SHA: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/)
    .optional(),
});

/** Configuration de l'API. */
export type ApiConfig = z.infer<typeof apiEnvSchema>;

/** Charge et valide la configuration (lève `ConfigError` sans révéler de valeur). */
export function loadApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return loadConfig(apiEnvSchema, env);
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
