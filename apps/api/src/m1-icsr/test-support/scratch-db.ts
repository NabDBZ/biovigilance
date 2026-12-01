/**
 * Base PostgreSQL jetable des tests de M1 : créée depuis `TEST_DATABASE_URL`, migrée par
 * `prisma migrate deploy` (toutes les migrations depuis `0001_core`, `packages/db`), puis supprimée.
 * Sans `TEST_DATABASE_URL`, les tests base de données sont sautés (erreur en CI).
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
/** Racine du monodépôt (dossier qui contient `pnpm-workspace.yaml`), depuis le répertoire courant. */
function repoRoot(): string {
  let dir = process.cwd();
  while (!existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Racine du monodépôt introuvable.');
    dir = parent;
  }
  return dir;
}
const DB_PKG = path.join(repoRoot(), 'packages', 'db');

/** URL d'administration des bases de test. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
/** Vrai si une base de test est disponible. */
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests PostgreSQL de M1.');
}

async function admin(sql: string): Promise<void> {
  const c = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

/** Base jetable migrée et client connecté. */
export interface ScratchDb {
  name: string;
  url: string;
  client: pg.Client;
  close: () => Promise<void>;
}

/** Crée une base `biovigil_m1_<label>_<aléa>`, rejoue les migrations et connecte un client. */
export async function createMigratedDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m1_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin(`CREATE DATABASE "${name}"`);
  const url = new URL(TEST_DATABASE_URL ?? '');
  url.pathname = `/${name}`;
  await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  return {
    name,
    url: url.toString(),
    client,
    close: async () => {
      await client.end();
      await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}

/** Exécute une requête qui doit échouer ; renvoie le message PostgreSQL. */
export async function pgError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('La requête aurait dû échouer.');
}

/** UUID v7 synthétique déterministe. */
export function synthUuid(n: number): string {
  return `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
}

/** Lignes de référence synthétiques minimales (organisations, utilisateur, partenaire, produit). */
export const SYNTH_REF = {
  biomedOrg: synthUuid(0x1001),
  licensorOrg: synthUuid(0x1002),
  user: synthUuid(0x2001),
  licensorPartner: synthUuid(0x3001),
  product: synthUuid(0x5001),
  presentation: synthUuid(0x5002),
} as const;

/** Insère les lignes de référence synthétiques. */
export async function seedReferences(c: pg.Client): Promise<void> {
  await c.query(
    `INSERT INTO organizations (id, legal_name, address, country_code, updated_at) VALUES
       ($1, 'SYNTH Biomed', '{}', 'CA', now()), ($2, 'SYNTH Concédant', '{}', 'IN', now())`,
    [SYNTH_REF.biomedOrg, SYNTH_REF.licensorOrg],
  );
  await c.query(
    `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
     VALUES ($1, 'https://login.example.test', 'synth-1', 'synth1@exemple.test', 'SYNTH Spécialiste', now())`,
    [SYNTH_REF.user],
  );
  await c.query(
    `INSERT INTO partners (id, organization_id, partner_type, updated_at) VALUES ($1, $2, 'licensor', now())`,
    [SYNTH_REF.licensorPartner, SYNTH_REF.licensorOrg],
  );
  await c.query(
    `INSERT INTO products (id, brand_name, dosage_form, route, status, updated_at)
     VALUES ($1, 'SYNTH Bio-Oxycodone', 'comprimé', 'orale', 'marketed', now())`,
    [SYNTH_REF.product],
  );
}

/**
 * Retire les clés vers les tables du socle (`*_xfk`) d'une base jetable : M0 reste simulé
 * (utilisateurs, signatures, échéances en mémoire) ; contraintes et déclencheurs de M1 conservés.
 */
export async function dropCoreForeignKeys(client: pg.Client): Promise<void> {
  await client.query(`DO $$ DECLARE r record; BEGIN
    FOR r IN SELECT conrelid::regclass AS t, conname FROM pg_constraint
      WHERE conname LIKE '%\\_xfk' LOOP
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.t, r.conname);
    END LOOP; END $$`);
}
