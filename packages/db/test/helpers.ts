/**
 * Outils de test : chaque fichier de test crée sa propre base PostgreSQL jetable
 * (`biovigil_m004_<suffixe>`) à partir de TEST_DATABASE_URL, y applique les migrations, puis la supprime.
 * Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);

export const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(PKG_DIR, 'node_modules', '.bin');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

/** En CI, l'absence de base de test est une erreur ; en local, les tests base de données sont sautés. */
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests de @biovigil/db.');
}

export function databaseUrl(dbName: string): string {
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${dbName}`;
  return url.toString();
}

async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export interface ScratchDb {
  name: string;
  url: string;
  drop: () => Promise<void>;
}

export async function createScratchDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m004_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  return {
    name,
    url: databaseUrl(name),
    drop: () =>
      admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)).then(() => undefined),
  };
}

export async function prisma(
  args: string[],
  dbUrl: string,
): Promise<{ stdout: string; stderr: string }> {
  return run(path.join(BIN, 'prisma'), args, {
    cwd: PKG_DIR,
    env: { ...process.env, DATABASE_URL: dbUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
}

export async function migrateDeploy(dbUrl: string): Promise<string> {
  const { stdout } = await prisma(['migrate', 'deploy'], dbUrl);
  return stdout;
}

export async function runSeed(dbUrl: string): Promise<string> {
  const { stdout } = await run(path.join(BIN, 'tsx'), ['seed/synthetic/index.ts'], {
    cwd: PKG_DIR,
    env: { ...process.env, DATABASE_URL: dbUrl, NODE_ENV: 'test' },
  });
  return stdout;
}

export async function connect(dbUrl: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  return client;
}

/** Fait échouer la promesse attendue et renvoie le message d'erreur PostgreSQL. */
export async function pgError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('La requête aurait dû échouer.');
}

export const ZERO_HASH = '0'.repeat(64);

/** Hachage fictif (64 hex) pour insérer une chaîne d'audit de test. */
export function fakeHash(n: number): string {
  return n.toString(16).padStart(64, 'a');
}

export function uuid7(n: number): string {
  return `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
}
