/**
 * Outils de test du bus : base PostgreSQL jetable (`biovigil_m020_<suffixe>`) migrée avec
 * `packages/db`, Redis local (files à nom unique, purgées à la fin), attente active bornée.
 * Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import type { Actor, RequestContext, UUID } from '@biovigil/contracts';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
export const hasRedis = Boolean(REDIS_URL);
if ((!hasDatabase || !hasRedis) && process.env.CI) {
  throw new Error('TEST_DATABASE_URL et REDIS_URL sont obligatoires en CI pour @biovigil/events.');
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
  drop: () => Promise<void>;
}

/** Crée une base jetable et y applique les migrations de `packages/db`. */
export async function createMigratedDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m020_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  return {
    url: url.toString(),
    drop: () =>
      admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)).then(() => undefined),
  };
}

/** Nom de file unique par test. */
export function uniqueQueueName(label: string): string {
  return `biovigil-test-m020-${label}-${randomBytes(4).toString('hex')}`;
}

/** Contexte d'un utilisateur synthétique. */
export function userContext(): RequestContext {
  const actor: Actor = {
    kind: 'user',
    id: '0190b000-0000-7000-8000-0000000000aa' as UUID,
    roles: ['admin_system'],
    permissions: new Set(),
  };
  return { actor, locale: 'fr', correlationId: `test-${randomBytes(4).toString('hex')}` };
}

/** Charge utile synthétique de `core.referential.updated`. */
export function referentialPayload() {
  return { kind: 'product' as const, id: randomUUID() as UUID, changedPaths: ['brandName'] };
}

/** Attend qu'une condition soit vraie (≤ `timeoutMs`). */
export async function waitFor(
  cond: () => boolean | Promise<boolean>,
  timeoutMs = 10_000,
  stepMs = 25,
): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error('condition non atteinte dans le délai');
}

/** Attend une erreur et retourne son code (`BiovigilError.code`) et son texte sérialisé. */
export async function rejection(
  p: Promise<unknown> | (() => unknown),
): Promise<{ code: string; key: string; text: string }> {
  try {
    await (typeof p === 'function' ? p() : p);
  } catch (error) {
    const e = error as { code?: string; i18nKey?: string; message?: string; details?: unknown };
    return {
      code: e.code ?? 'NO_CODE',
      key: e.i18nKey ?? '',
      text: `${e.message ?? ''} ${JSON.stringify(e.details ?? null)}`,
    };
  }
  throw new Error('rejet attendu');
}

/** Valeur « canari » : ne doit jamais apparaître dans une erreur, un journal ou Redis. */
export const PII_CANARY = 'Canari-Tremblay-1957-03-14';
