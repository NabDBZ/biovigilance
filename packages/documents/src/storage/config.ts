/**
 * Configuration du stockage objet (variables d'environnement via `@biovigil/config` ; aucun
 * secret dans le code). Les identifiants S3 suivent la chaîne de fournisseurs standard du SDK
 * (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, identité gérée…) : ils ne transitent pas ici.
 *
 * | Variable | Rôle |
 * |---|---|
 * | `STORAGE_DRIVER` | `s3` (défaut) ou `local` (développement et tests ; interdit en production) |
 * | `STORAGE_BUCKET` | compartiment (créé avec le verrou d'objet activé) |
 * | `STORAGE_S3_ENDPOINT` | point de terminaison compatible S3 (MinIO, fournisseur canadien) |
 * | `STORAGE_S3_REGION` | région (au Québec, `01_architecture.md` §8 ; **à confirmer**, M0 Q-01) |
 * | `STORAGE_S3_FORCE_PATH_STYLE` | `true` pour MinIO |
 * | `STORAGE_LOCAL_ROOT` | répertoire du pilote local |
 * | `STORAGE_LOCAL_SIGNING_KEY` | clé HMAC des URL signées du pilote local (≥ 32 caractères) |
 * | `STORAGE_LOCAL_PUBLIC_BASE_URL` | base des URL signées du pilote local |
 *
 * @packageDocumentation
 */
import { S3Client } from '@aws-sdk/client-s3';
import { ConfigError, loadConfig } from '@biovigil/config';
import { z } from 'zod';
import type { ObjectBackend } from './backend.js';
import { LocalFsObjectBackend } from './local-backend.js';
import { S3ObjectBackend } from './s3-backend.js';

/** Schéma des variables du stockage objet. */
export const storageEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'validation', 'production']).default('development'),
    STORAGE_DRIVER: z.enum(['s3', 'local']).default('s3'),
    STORAGE_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
      .default('biovigil-files'),
    STORAGE_S3_ENDPOINT: z.string().url().optional(),
    STORAGE_S3_REGION: z.string().min(1).optional(),
    STORAGE_S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    STORAGE_LOCAL_ROOT: z.string().min(1).default('.data/object-store'),
    STORAGE_LOCAL_SIGNING_KEY: z.string().min(32).optional(),
    STORAGE_LOCAL_PUBLIC_BASE_URL: z
      .string()
      .url()
      .default('http://localhost:3001/api/v1/m0/files/local'),
  })
  .passthrough();

/** Configuration du stockage objet. */
export type StorageEnv = z.infer<typeof storageEnvSchema>;

/** Charge et contrôle la configuration ; le pilote local est refusé en production. */
export function loadStorageConfig(
  env: Record<string, string | undefined> = process.env,
): StorageEnv {
  const cfg = loadConfig(storageEnvSchema, env);
  if (
    cfg.STORAGE_DRIVER === 'local' &&
    (cfg.NODE_ENV === 'production' || cfg.NODE_ENV === 'validation')
  ) {
    throw new ConfigError(['STORAGE_DRIVER (local interdit en production et en validation)']);
  }
  // Région sans valeur par défaut : elle doit être au Québec (01_architecture.md §8, M0 Q-01).
  if (cfg.STORAGE_DRIVER === 's3' && !cfg.STORAGE_S3_REGION) {
    throw new ConfigError(['STORAGE_S3_REGION']);
  }
  if (cfg.STORAGE_DRIVER === 'local' && !cfg.STORAGE_LOCAL_SIGNING_KEY) {
    throw new ConfigError(['STORAGE_LOCAL_SIGNING_KEY']);
  }
  return cfg;
}

/** Construit l'adaptateur du stockage objet à partir de la configuration. */
export function createObjectBackend(cfg: StorageEnv): ObjectBackend {
  if (cfg.STORAGE_DRIVER === 'local') {
    return new LocalFsObjectBackend({
      root: cfg.STORAGE_LOCAL_ROOT,
      bucket: cfg.STORAGE_BUCKET,
      signingKey: cfg.STORAGE_LOCAL_SIGNING_KEY ?? '',
      publicBaseUrl: cfg.STORAGE_LOCAL_PUBLIC_BASE_URL,
    });
  }
  const client = new S3Client({
    region: cfg.STORAGE_S3_REGION,
    forcePathStyle: cfg.STORAGE_S3_FORCE_PATH_STYLE,
    ...(cfg.STORAGE_S3_ENDPOINT ? { endpoint: cfg.STORAGE_S3_ENDPOINT } : {}),
  });
  return new S3ObjectBackend({ client, bucket: cfg.STORAGE_BUCKET });
}
