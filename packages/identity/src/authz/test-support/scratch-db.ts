/**
 * Outils de test (exclus de la compilation) : base PostgreSQL jetable `biovigil_m013_<hex>` créée
 * depuis `TEST_DATABASE_URL`, migrée avec les migrations de `@biovigil/db`, puis supprimée.
 * Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';

const run = promisify(execFile);

/** URL de la base d'administration des tests. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

/** Vrai si les tests sur base peuvent s'exécuter (obligatoire en CI). */
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests de @biovigil/identity.');
}

const DB_PKG = fileURLToPath(new URL('../../../node_modules/@biovigil/db/', import.meta.url));

async function admin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Base jetable migrée. */
export interface ScratchDb {
  url: string;
  prisma: PrismaClient;
  drop(): Promise<void>;
}

/** Crée et migre une base jetable. */
export async function createScratchDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m013_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('nom de base invalide');
  await admin(`CREATE DATABASE "${name}"`);
  const url = new URL(TEST_DATABASE_URL ?? '');
  url.pathname = `/${name}`;
  await run(`${DB_PKG}node_modules/.bin/prisma`, ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  const prisma = new PrismaClient({ datasourceUrl: url.toString() });
  return {
    url: url.toString(),
    prisma,
    async drop() {
      await prisma.$disconnect();
      await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}
