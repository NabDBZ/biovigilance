/**
 * Outils de test du stockage : base PostgreSQL jetable (`biovigil_m018_<suffixe>`) migrée avec
 * `packages/db`, audit espion, contexte synthétique. Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import type {
  Actor,
  AuditRecordInput,
  AuditService,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests de @biovigil/documents.');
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
  const name = `biovigil_m018_${label}_${randomBytes(4).toString('hex')}`;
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

/** Audit espion : enregistre les appels à `record` (les autres méthodes sont hors sujet). */
export class SpyAudit implements AuditService {
  readonly records: { input: AuditRecordInput; hadTx: boolean }[] = [];

  async record(ctx: TxRequestContext, input: AuditRecordInput) {
    if (!ctx.tx) throw new Error('transaction obligatoire');
    this.records.push({ input, hadTx: true });
    return {
      id: '0190b000-0000-7000-8000-000000000001' as UUID,
      seq: BigInt(this.records.length),
      hash: '0'.repeat(64),
      at: new Date().toISOString(),
    };
  }
  query(): never {
    throw new Error('hors sujet');
  }
  history(): never {
    throw new Error('hors sujet');
  }
  verifyChain(): never {
    throw new Error('hors sujet');
  }
  exportForInspection(): never {
    throw new Error('hors sujet');
  }
}

/** Contexte d'un utilisateur synthétique. */
export function userContext(permissions: string[] = []): RequestContext {
  const actor: Actor = {
    kind: 'user',
    id: '0190b000-0000-7000-8000-0000000000aa' as UUID,
    roles: ['pv_specialist'],
    permissions: new Set(permissions),
  };
  return { actor, locale: 'fr', correlationId: `test-${randomBytes(4).toString('hex')}` };
}

/** Horloge réglable. */
export class TestClock {
  constructor(private at: Date = new Date('2026-11-28T15:00:00.000Z')) {}
  now = (): Date => new Date(this.at);
  advance(ms: number): void {
    this.at = new Date(this.at.getTime() + ms);
  }
}

export const DAY_MS = 86_400_000;

export const bytesOf = (s: string): Uint8Array => new TextEncoder().encode(s);

/** Lit un flux web entier. */
export async function readStream(stream: ReadableStream): Promise<Uint8Array> {
  const reader = (stream as ReadableStream<Uint8Array>).getReader();
  const parts: number[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(...value);
  }
  return new Uint8Array(parts);
}

/** Attend une `BiovigilError` du code donné. */
export async function errorCodeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (error) {
    return (error as { code?: string }).code ?? 'NO_CODE';
  }
  throw new Error('rejet attendu');
}
