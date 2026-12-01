/**
 * Base PostgreSQL jetable des tests de M8 (`biovigil_m8_<label>_<aléa>`) : créée depuis
 * `TEST_DATABASE_URL`, migrée par `prisma migrate deploy`, puis supprimée. Sans
 * `TEST_DATABASE_URL`, les tests base de données sont sautés (erreur en CI).
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';

const run = promisify(execFile);

function repoRoot(): string {
  let dir = process.cwd();
  while (!existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Racine du monodépôt introuvable.');
    dir = parent;
  }
  return dir;
}

/** URL d'administration des bases de test. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
/** Vrai si une base de test est disponible. */
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests PostgreSQL de M8.');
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

/** Base jetable migrée, client Prisma et client `pg`. */
export interface M8ScratchDb {
  url: string;
  prisma: PrismaClient;
  client: pg.Client;
  close: () => Promise<void>;
}

/** Crée une base jetable, rejoue les migrations et ouvre les clients. */
export async function createM8ScratchDb(label: string): Promise<M8ScratchDb> {
  const name = `biovigil_m8_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin(`CREATE DATABASE "${name}"`);
  const url = new URL(TEST_DATABASE_URL ?? '');
  url.pathname = `/${name}`;
  const dbPkg = path.join(repoRoot(), 'packages', 'db');
  await run(path.join(dbPkg, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: dbPkg,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  const prisma = new PrismaClient({ datasourceUrl: url.toString() });
  return {
    url: url.toString(),
    prisma,
    client,
    close: async () => {
      await prisma.$disconnect();
      await client.end();
      await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}
