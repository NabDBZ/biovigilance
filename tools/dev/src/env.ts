/**
 * Environnement du démarrage local (`pnpm dev:all`) : valeurs de développement **sans secret
 * réel**. Les clés locales (KEK des PII, signature des URL du stockage local, secret du client
 * OIDC de développement, clé HMAC du journal des connexions) sont générées au premier démarrage
 * et gardées dans `tools/dev/.data/secrets.json` (non versionné). Toute variable déjà définie dans
 * l'environnement l'emporte.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Ports et adresses du démarrage local. */
export const DEV_PORTS = { api: 4000, web: 3000, issuer: 4100 } as const;

/** Clés locales générées (développement seulement). */
export interface DevSecrets {
  kek: string;
  blindIndexKey: string;
  storageSigningKey: string;
  oidcClientSecret: string;
  authEventHmacKey: string;
}

/** Génère des clés locales aléatoires. */
export function generateSecrets(): DevSecrets {
  const b64 = (n: number) => randomBytes(n).toString('base64');
  const hex = (n: number) => randomBytes(n).toString('hex');
  return {
    kek: b64(32),
    blindIndexKey: b64(32),
    storageSigningKey: hex(32),
    oidcClientSecret: hex(24),
    authEventHmacKey: hex(32),
  };
}

/** Lit (ou crée) les clés locales dans `<dataDir>/secrets.json`. */
export function loadOrCreateSecrets(dataDir: string): DevSecrets {
  const file = path.join(dataDir, 'secrets.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as DevSecrets;
  mkdirSync(dataDir, { recursive: true });
  const secrets = generateSecrets();
  writeFileSync(file, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  return secrets;
}

/** Environnement commun de l'API, du travailleur et du web. */
export function buildDevEnv(
  input: { dataDir: string; secrets: DevSecrets },
  base: Record<string, string | undefined> = {},
): Record<string, string> {
  const { secrets } = input;
  const api = `http://localhost:${DEV_PORTS.api}`;
  const web = `http://localhost:${DEV_PORTS.web}`;
  const defaults: Record<string, string> = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://biovigil:biovigil@localhost:5432/biovigil_dev',
    REDIS_URL: 'redis://localhost:6379',
    APP_TIMEZONE_DISPLAY: 'America/Toronto',
    DATA_REGION: 'canada-east-dev',
    // Session OIDC par l'émetteur de développement ; le bouchon `dev-stub` reste accepté.
    OIDC_MODE: 'dev-stub',
    DEV_OIDC_ISSUER_URL: `http://127.0.0.1:${DEV_PORTS.issuer}`,
    OIDC_CLIENT_ID: 'biovigil-dev',
    OIDC_CLIENT_SECRET: secrets.oidcClientSecret,
    OIDC_REDIRECT_URI: `${api}/api/v1/m0/auth/callback`,
    AUTH_EVENT_HMAC_KEY: secrets.authEventHmacKey,
    API_HOST: 'localhost',
    API_PORT: String(DEV_PORTS.api),
    WEB_BASE_URL: web,
    ESIGN_REAUTH_REDIRECT_URI: `${web}/fr/documents/sign/callback`,
    PII_LOCAL_KEKS: `kek-dev:${secrets.kek}`,
    PII_LOCAL_KEK_CURRENT: 'kek-dev',
    PII_BLIND_INDEX_KEY: secrets.blindIndexKey,
    STORAGE_DRIVER: 'local',
    STORAGE_BUCKET: 'biovigil-dev',
    STORAGE_LOCAL_ROOT: path.join(input.dataDir, 'object-store'),
    STORAGE_LOCAL_SIGNING_KEY: secrets.storageSigningKey,
    STORAGE_LOCAL_PUBLIC_BASE_URL: `${api}/api/v1/m0/files/local`,
    PDF_RENDERER: 'libreoffice',
    WEB_PORT: String(DEV_PORTS.web),
    NEXT_PUBLIC_API_BASE_URL: api,
  };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(defaults)) out[k] = base[k] ?? v;
  return out;
}
