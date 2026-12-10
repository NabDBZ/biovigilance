/**
 * Préparation de la base de développement (`pnpm dev:all`) : création de la base si besoin,
 * migrations de `@biovigil/db`, jeu 100 % synthétique (`db:seed:synthetic`), catalogue des rôles
 * (`syncRoleCatalog`), rattachement des comptes synthétiques à l'émetteur OIDC de développement,
 * déclaration de signature acceptée (démonstration seulement) et données de référence du dépôt
 * documentaire (classe de conservation PV 25 ans, nœud de classement, plan de signatures des SOP).
 *
 * Écritures directes hors `audit.record` comme le jeu synthétique lui-même : **jamais** sur une
 * base de production (refus si `NODE_ENV=production`).
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import pg from 'pg';
import { ESIGN_DECLARATION } from '@biovigil/esign';
import { PermissionCatalog, syncRoleCatalog } from '@biovigil/identity/authz';

const run = promisify(execFile);

/** Racine du monodépôt. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DB_PKG = path.join(REPO_ROOT, 'packages/db');

/** Émetteur fictif des comptes du jeu synthétique (`packages/db/seed/synthetic/data.ts`). */
export const SYNTHETIC_OIDC_ISSUER = 'https://login.example.test/biovigil-synthetic/v2.0';

/** Nœud de classement de démonstration. */
export const DEV_CLASSIFICATION_CODE = 'PV-03-02';

function assertNotProduction(env: Record<string, string | undefined>): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Préparation de développement refusée en production.');
  }
}

/** Crée la base de l'URL si elle n'existe pas (connexion à la base `postgres`). */
export async function ensureDatabase(url: string): Promise<boolean> {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('nom de base invalide');
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.rowCount) return false;
    await client.query(`CREATE DATABASE "${name}"`);
    return true;
  } finally {
    await client.end();
  }
}

/** Applique les migrations de `@biovigil/db`. */
export async function migrate(env: Record<string, string | undefined>): Promise<void> {
  assertNotProduction(env);
  await run(path.join(DB_PKG, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, ...env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
}

/** Amorce le jeu synthétique (idempotent). */
export async function seedSynthetic(env: Record<string, string | undefined>): Promise<void> {
  assertNotProduction(env);
  await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), ['seed/synthetic/index.ts'], {
    cwd: DB_PKG,
    env: { ...process.env, ...env },
  });
}

/**
 * Amorce le jeu commun inter-modules (`seed/synthetic-cross`, idempotent) : comptes de service des
 * modules, licence RSD synthétique, classement des messages E2B.
 */
export async function seedSyntheticCross(env: Record<string, string | undefined>): Promise<void> {
  assertNotProduction(env);
  await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), ['seed/synthetic-cross/index.ts'], {
    cwd: DB_PKG,
    env: { ...process.env, ...env },
  });
}

/** Compte de test synthétique. */
export interface DevAccount {
  /** Clé de l'émetteur de développement (`login_hint`). */
  hint: string;
  subject: string;
  email: string;
  displayName: string;
  roles: string[];
}

/** Données de développement prêtes à l'emploi ; renvoie les comptes de test. */
export async function prepareDevData(
  prisma: PrismaClient,
  opts: { issuer: string; acceptEsignDeclaration?: boolean; now?: Date },
): Promise<DevAccount[]> {
  assertNotProduction(process.env);
  const now = opts.now ?? new Date();
  await syncRoleCatalog(prisma, new PermissionCatalog());
  // Comptes synthétiques : émetteur de développement (identifiant IdP `synthetic-<rôle>`).
  await prisma.user.updateMany({
    where: { oidcIssuer: SYNTHETIC_OIDC_ISSUER, isServiceAccount: false },
    data: { oidcIssuer: opts.issuer },
  });
  if (opts.acceptEsignDeclaration ?? true) {
    await prisma.user.updateMany({
      where: { oidcIssuer: opts.issuer, isServiceAccount: false, status: 'active' },
      data: { esignDeclarationVersion: ESIGN_DECLARATION.version, esignDeclarationAcceptedAt: now },
    });
  }
  await prisma.retentionClass.upsert({
    where: { code: 'PV_RECORDS_25Y' },
    update: {},
    create: {
      code: 'PV_RECORDS_25Y',
      version: 1,
      titleFr: 'Dossiers de pharmacovigilance (25 ans)',
      titleEn: 'Pharmacovigilance records (25 years)',
      // REQ-M0-042 : RAD C.01.020(1)-(2), 25 ans après la création.
      legalBasis: 'RAD C.01.020(2)',
      trigger: 'created',
      durationYears: 25,
      endAction: 'review',
    },
  });
  await prisma.classificationNode.upsert({
    where: { code: DEV_CLASSIFICATION_CODE },
    update: {},
    create: {
      code: DEV_CLASSIFICATION_CODE,
      titleFr: 'Procédures de pharmacovigilance',
      titleEn: 'Pharmacovigilance procedures',
      defaultRetentionClass: 'PV_RECORDS_25Y',
      defaultConfidentiality: 'internal',
    },
  });
  await prisma.documentTypePolicy.upsert({
    where: { documentType: 'sop' },
    update: {},
    create: {
      documentType: 'sop',
      requiredSteps: [
        { order: 1, meaning: 'reviewed', role: 'qa' },
        { order: 2, meaning: 'approved', role: 'pv_head' },
      ],
      numberingPattern: 'BIO-SOP-{area}-{seq:3}',
      defaultRetention: 'PV_RECORDS_25Y',
      periodicReviewMonths: 24,
    },
  });
  const users = await prisma.user.findMany({
    where: { oidcIssuer: opts.issuer, isServiceAccount: false, status: 'active' },
    include: { roleAssignments: { where: { revokedAt: null } } },
    orderBy: { email: 'asc' },
  });
  return users.map((u) => ({
    hint: u.oidcSubject.replace(/^synthetic-/, ''),
    subject: u.oidcSubject,
    email: u.email,
    displayName: u.displayName,
    roles: [...new Set(u.roleAssignments.map((a) => a.roleCode))].sort(),
  }));
}

/** Version du MedDRA fictif chargée en développement (codes 19999xxx, « synthetic-not-meddra »). */
export const DEV_MEDDRA_VERSION = '29.1';

/**
 * Charge le MedDRA **fictif** de M1 (jeu `synthetic-not-meddra`, aucune donnée MSSO) dans les
 * tables `meddra_*`, non actif, comme le banc D2 : le codage des cas de démonstration est possible
 * sans fichier sous licence. Idempotent. Développement seulement (écrit hors `audit.record`, comme
 * les jeux synthétiques) ; l'activation reste une signature (`activateSyntheticMeddra`).
 */
export async function loadSyntheticMeddra(prisma: PrismaClient): Promise<boolean> {
  assertNotProduction(process.env);
  if (await prisma.meddraVersion.findUnique({ where: { version: DEV_MEDDRA_VERSION } })) {
    return false;
  }
  // Code de M1 (apps/api), chargé à l'exécution par tsx : aucune dépendance de compilation.
  const src = (rel: string) =>
    pathToFileURL(path.join(REPO_ROOT, 'apps/api/src/m1-icsr/meddra', rel)).href;
  const fixtures = (await import(src('fixtures/synthetic.ts'))) as {
    syntheticMeddraZip(version: string, language: 'en' | 'fr'): Uint8Array;
  };
  const dist = (await import(src('distribution.ts'))) as {
    parseLanguageSet(lang: string, files: unknown, version: string): unknown;
    buildVersionData(version: string, en: unknown, fr: unknown): { data: unknown };
  };
  const zip = (await import(src('zip.ts'))) as { readZip(bytes: Uint8Array): unknown };
  const store = (await import(src('prisma-store.ts'))) as {
    PrismaMeddraStore: new (db: PrismaClient) => {
      insertVersion(tctx: unknown, rec: unknown, data: unknown): Promise<unknown>;
    };
  };
  const set = (lang: 'en' | 'fr') =>
    dist.parseLanguageSet(
      lang,
      zip.readZip(fixtures.syntheticMeddraZip(DEV_MEDDRA_VERSION, lang)),
      DEV_MEDDRA_VERSION,
    );
  const { data } = dist.buildVersionData(DEV_MEDDRA_VERSION, set('en'), set('fr'));
  await new store.PrismaMeddraStore(prisma).insertVersion(
    {},
    {
      version: DEV_MEDDRA_VERSION,
      languages: ['en', 'fr'],
      releasedAt: '2026-09-01',
      loadedAt: new Date().toISOString(),
      filesSha256: [],
      active: false,
    },
    data,
  );
  return true;
}

/** Session minimale de l'API (`HttpSession`) : appels JSON et preuve de signature. */
export interface SigningSession {
  ok<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<T>;
  esignProof(challenge: { challengeId: string; reauthUrl: string }): Promise<unknown>;
}

/** Issue de l'activation du MedDRA fictif. */
export type SyntheticMeddraActivation = 'activated' | 'already_active' | 'other_active' | 'absent';

/**
 * Active le MedDRA **fictif** chargé par `loadSyntheticMeddra` par le parcours réel de M1 :
 * défi puis activation signée par `pv_head` (`POST /m1/meddra/versions/{v}/sign-challenge` puis
 * `…/activate`, réauthentification de l'émetteur de développement), donc auditée et annoncée par
 * `icsr.meddra_version.activated` (M2 compile alors les RSA sans cas codé). Développement
 * seulement (refus si `NODE_ENV=production`) et seulement le jeu fictif : version
 * `DEV_MEDDRA_VERSION` sans empreinte de fichier (un chargement réel en porte toujours). Aucune
 * activation si une version est déjà active (jamais de bascule d'une version réelle). Idempotent.
 */
export async function activateSyntheticMeddra(
  session: SigningSession,
  env: Record<string, string | undefined> = process.env,
): Promise<SyntheticMeddraActivation> {
  assertNotProduction(env);
  const versions = await session.ok<{ version: string; active: boolean; filesSha256: string[] }[]>(
    'GET',
    '/m1/meddra/versions',
  );
  const synthetic = versions.find(
    (v) => v.version === DEV_MEDDRA_VERSION && v.filesSha256.length === 0,
  );
  if (synthetic?.active) return 'already_active';
  if (versions.some((v) => v.active)) return 'other_active';
  if (!synthetic) return 'absent';
  const path = `/m1/meddra/versions/${DEV_MEDDRA_VERSION}`;
  const challenge = await session.ok<{ challengeId: string; reauthUrl: string }>(
    'POST',
    `${path}/sign-challenge`,
  );
  await session.ok('POST', `${path}/activate`, { esign: await session.esignProof(challenge) });
  return 'activated';
}
