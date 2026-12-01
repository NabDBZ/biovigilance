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

/** Ports du démarrage local. */
export interface DevPorts {
  api: number;
  web: number;
  issuer: number;
  /** Simulateur M6 (FDA ESG, Santé Canada, Canada Vigilance). */
  sim: number;
}

/** Ports par défaut. */
export const DEV_PORTS: Readonly<DevPorts> = { api: 4000, web: 3000, issuer: 4100, sim: 4080 };

/**
 * Ports selon l'environnement (`DEV_API_PORT`, `DEV_WEB_PORT`, `DEV_ISSUER_PORT`,
 * `DEV_SIM_PORT`) : plusieurs piles peuvent tourner sur la même machine (tests de bout en bout).
 */
export function devPorts(base: Record<string, string | undefined> = {}): DevPorts {
  const port = (name: string, d: number) => {
    const n = Number(base[name]);
    return Number.isInteger(n) && n > 0 && n < 65_536 ? n : d;
  };
  return {
    api: port('DEV_API_PORT', DEV_PORTS.api),
    web: port('DEV_WEB_PORT', DEV_PORTS.web),
    issuer: port('DEV_ISSUER_PORT', DEV_PORTS.issuer),
    sim: port('DEV_SIM_PORT', DEV_PORTS.sim),
  };
}

/** Organisation Biomed synthétique (`seed/synthetic-cross`, `BIOMED_ORGANIZATION_ID`). */
export const DEV_BIOMED_ORGANIZATION_ID = '019acb00-0000-7000-8000-000000000101';

/** Licence RSD d'installation synthétique (`seed/synthetic-cross`). */
export const DEV_FACILITY_LICENCE_ID = '019acb00-0000-7000-9000-0000000a4f01';

/**
 * Dossier des données locales (`secrets.json`, stockage objet, identités AS2).
 *
 * La base `biovigil_dev` est partagée par toutes les extractions du dépôt (arbres de travail
 * git) : ses PII sont chiffrées avec la KEK de `secrets.json` et les ancrages WORM de la piste
 * d'audit vivent dans le stockage objet local. Un dossier propre à chaque extraction rendait ces
 * objets introuvables depuis une autre extraction (vérification de la chaîne en échec au seq 1,
 * PII indéchiffrables). Le dossier suit donc l'extraction principale (`git --git-common-dir`),
 * sauf `DEV_DATA_DIR` explicite.
 */
export function resolveDevDataDir(input: {
  repoRoot: string;
  /** Résultat de `git rev-parse --path-format=absolute --git-common-dir` (absent hors git). */
  gitCommonDir?: string | null;
  env?: Record<string, string | undefined>;
}): string {
  const explicit = input.env?.DEV_DATA_DIR?.trim();
  if (explicit) return path.resolve(explicit);
  const common = input.gitCommonDir?.trim();
  const root =
    common && path.isAbsolute(common) && path.basename(common) === '.git'
      ? path.dirname(common)
      : input.repoRoot;
  return path.join(root, 'tools/dev/.data');
}

/** Clés locales générées (développement seulement). */
export interface DevSecrets {
  kek: string;
  blindIndexKey: string;
  storageSigningKey: string;
  oidcClientSecret: string;
  authEventHmacKey: string;
  /** Jetons de développement des comptes de service (par rôle), régénérés à chaque démarrage. */
  serviceTokens?: Record<string, string>;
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

/** Enregistre les clés locales (fichier 0600). */
export function saveSecrets(dataDir: string, secrets: DevSecrets): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(path.join(dataDir, 'secrets.json'), `${JSON.stringify(secrets, null, 2)}\n`, {
    mode: 0o600,
  });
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
  input: { dataDir: string; secrets: DevSecrets; ports?: DevPorts },
  base: Record<string, string | undefined> = {},
): Record<string, string> {
  const { secrets } = input;
  const ports = input.ports ?? DEV_PORTS;
  const api = `http://localhost:${ports.api}`;
  const web = `http://localhost:${ports.web}`;
  const as2 = path.join(input.dataDir, 'as2');
  const defaults: Record<string, string> = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://biovigil:biovigil@localhost:5432/biovigil_dev',
    REDIS_URL: 'redis://localhost:6379',
    APP_TIMEZONE_DISPLAY: 'America/Toronto',
    DATA_REGION: 'canada-east-dev',
    // Session OIDC par l'émetteur de développement ; le bouchon `dev-stub` reste accepté.
    OIDC_MODE: 'dev-stub',
    DEV_OIDC_ISSUER_URL: `http://127.0.0.1:${ports.issuer}`,
    OIDC_CLIENT_ID: 'biovigil-dev',
    OIDC_CLIENT_SECRET: secrets.oidcClientSecret,
    OIDC_REDIRECT_URI: `${api}/api/v1/m0/auth/callback`,
    AUTH_EVENT_HMAC_KEY: secrets.authEventHmacKey,
    API_HOST: 'localhost',
    API_PORT: String(ports.api),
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
    WEB_PORT: String(ports.web),
    NEXT_PUBLIC_API_BASE_URL: api,
    // M4 : licence RSD d'installation synthétique (rattachement des incidents et rapports).
    M4_DEFAULT_FACILITY_LICENCE_ID: DEV_FACILITY_LICENCE_ID,
    // M6 : organisation du profil de l'entreprise (synthétique) ; sans elle, le profil ne peut
    // pas être créé et l'écran « Profil et contacts » reste « non configuré ».
    M6_ORGANIZATION_ID: DEV_BIOMED_ORGANIZATION_ID,
    // M6 : bac à sable Canada Vigilance vers le simulateur local (boucle locale seulement).
    M6_SANDBOX_CVP_URL: `http://127.0.0.1:${ports.sim}/cvp/as2`,
    M6_SANDBOX_AS2_CERT: path.join(as2, 'biovigil.cert.pem'),
    M6_SANDBOX_AS2_KEY: path.join(as2, 'biovigil.key.pem'),
    M6_SANDBOX_PARTNER_CERT: path.join(as2, 'simulator.cert.pem'),
    M6_DISPATCH_EVERY_MS: '2000',
    // Profil Santé Canada du bac à sable : identifiants synthétiques, R3 validé par la XSD de test.
    HC_CV_FORMAT: 'R3',
    HC_CV_SENDER_ID: 'BIOMED-SYNTH',
    HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
  };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(defaults)) out[k] = base[k] ?? v;
  return out;
}

/**
 * Intégrations externes volontairement désactivées en développement (aucun appel réseau sortant,
 * aucune transmission réelle) : seuls écarts admis au montage complet. `dev:all` les affiche en
 * information, jamais comme montage dégradé.
 */
export function disabledIntegrations(env: Record<string, string | undefined>): string[] {
  const out: string[] = [];
  if (env.M3_PUBMED_ENABLED !== 'true') out.push('PubMed (M3 : import manuel)');
  out.push('Embase (M3 : exécution manuelle)');
  out.push('connecteurs de M5 (sources désactivées : téléversement manuel)');
  out.push('canaux réels de M6 (ESG FDA, Santé Canada) : bac à sable vers le simulateur local');
  out.push('Microsoft Graph (M1 : boîte PV désactivée, P-05)');
  out.push('courriel des notifications (QO-52 : notifications internes seulement)');
  if (!env.HC_ICH_XSD_ENTRY) out.push('XSD ICH officielle (M1 : XSD de test du bac à sable)');
  return out;
}
