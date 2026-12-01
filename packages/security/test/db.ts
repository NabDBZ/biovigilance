/**
 * Base PostgreSQL jetable pour les tests (`biovigil_m016_<suffixe>`), créée à partir de
 * TEST_DATABASE_URL, migrée avec toutes les migrations de `packages/db`, puis supprimée.
 * Sans TEST_DATABASE_URL, les tests base de données sont sautés (erreur en CI).
 */
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI.');
}

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../db/migrations',
);

/** Applique toutes les migrations de `packages/db`, dans l'ordre (comme `migrate deploy`). */
async function migrate(client: pg.Client): Promise<void> {
  const dirs = (await readdir(MIGRATIONS, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const dir of dirs) {
    await client.query(await readFile(path.join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));
  }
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
  url: string;
  pg: pg.Client;
  drop: () => Promise<void>;
}

/** Crée une base jetable migrée ; `pg` est une connexion du propriétaire du schéma. */
export async function createScratchDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m016_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  await migrate(client);
  return {
    url: url.toString(),
    pg: client,
    drop: async () => {
      await client.end();
      await admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
    },
  };
}
