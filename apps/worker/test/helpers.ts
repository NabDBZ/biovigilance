/**
 * Outils des tests du travailleur : base PostgreSQL jetable (`biovigil_wrk_<suffixe>`) migrée
 * avec `packages/db`, Redis local, attente bornée. Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { Queue } from 'bullmq';
import { connectionFromUrl } from '@biovigil/events';
import type { SignalSource } from '../src/main.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../packages/db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
export const hasServices = Boolean(TEST_DATABASE_URL && REDIS_URL);
if (!hasServices && process.env.CI) {
  throw new Error('TEST_DATABASE_URL et REDIS_URL sont obligatoires en CI pour @biovigil/worker.');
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

/** Crée une base jetable migrée. */
export async function createMigratedDb(
  label: string,
): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `biovigil_wrk_${label}_${randomBytes(4).toString('hex')}`;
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

/** Préfixe de files unique. */
export function queuePrefix(label: string): string {
  return `biovigil-test-wrk-${label}-${randomBytes(4).toString('hex')}`;
}

/** Source de signaux de test. */
export class FakeSignals extends EventEmitter implements SignalSource {
  override once(signal: 'SIGTERM' | 'SIGINT', listener: () => void): this {
    return super.once(signal, listener);
  }
}

/** Purge les files de test d'un préfixe (tâches répétées comprises). */
export async function purgeQueues(
  prefix: string,
  redisUrl: string,
  extra: readonly string[] = [],
): Promise<void> {
  for (const suffix of ['deadlines', 'events', 'events-dlq', 'notifications', ...extra]) {
    const q = new Queue(`${prefix}-${suffix}`, { connection: connectionFromUrl(redisUrl) });
    await q.obliterate({ force: true });
    await q.close();
  }
}

/** Attend qu'une condition soit vraie. */
export async function waitFor(
  cond: () => boolean | Promise<boolean>,
  timeoutMs = 45_000, // sous charge (suite complète en parallèle), le cycle peut être lent
): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('condition non atteinte dans le délai');
}
