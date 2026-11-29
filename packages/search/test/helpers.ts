/**
 * Outils de test de `@biovigil/search` : base PostgreSQL jetable (`biovigil_m040_<suffixe>`)
 * migrée avec `packages/db`, autorisation simplifiée. Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  type Actor,
  type AuthzService,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour @biovigil/search.');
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

/** Base jetable migrée. */
export interface ScratchDb {
  url: string;
  prisma: PrismaClient;
  drop: () => Promise<void>;
}

/** Crée une base jetable et y applique les migrations de `packages/db`. */
export async function createMigratedDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m040_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  const prisma = new PrismaClient({ datasourceUrl: url.toString() });
  return {
    url: url.toString(),
    prisma,
    drop: async () => {
      await prisma.$disconnect();
      await admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
    },
  };
}

/** Autorisation simplifiée : permissions portées par l'acteur (attributs ignorés). */
export const actorAuthz: Pick<AuthzService, 'can' | 'assert'> = {
  can: async (ctx, permission) => ctx.actor.permissions.has(permission),
  assert: async (ctx, permission) => {
    if (!ctx.actor.permissions.has(permission)) {
      throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
    }
  },
};

/** Contexte d'un acteur synthétique. */
export function contextOf(permissions: string[], id: UUID = randomUUID() as UUID): RequestContext {
  const actor: Actor = { kind: 'user', id, roles: [], permissions: new Set(permissions) };
  return { actor, locale: 'fr', correlationId: `test-${randomUUID()}` };
}
