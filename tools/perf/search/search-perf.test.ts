/**
 * Lot M0-44 : performance de la recherche sur 10 ans de données synthétiques (REQ-M0-043,
 * `01_architecture.md` §7 : p95 < 2 s). Taille du jeu : `PERF_SEARCH_ROWS` (défaut 100 000 en
 * CI ; `perf:search` en charge 200 000 par défaut).
 */
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { PrismaSearchService } from '@biovigil/search';
import { percentile, seedSearchDataset } from './dataset.js';
import { runSearchLoadTest } from './load-test.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../packages/db');
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const ROWS = Number(process.env.PERF_SEARCH_ROWS ?? 100_000);

async function admin(sql: string): Promise<void> {
  const c = new pg.Client({ connectionString: ADMIN_URL });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

describe('percentile', () => {
  it('rang le plus proche', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(percentile([], 95)).toBe(0);
  });
});

describe.skipIf(!ADMIN_URL)('M0-44 : charge de la recherche', () => {
  const name = `biovigil_m044_perf_${randomBytes(4).toString('hex')}`;
  let prisma: PrismaClient;

  beforeAll(async () => {
    await admin(`CREATE DATABASE "${name}"`);
    const url = new URL(ADMIN_URL!);
    url.pathname = `/${name}`;
    await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
      cwd: DB_PKG,
      env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    });
    prisma = new PrismaClient({ datasourceUrl: url.toString() });
    await seedSearchDataset(prisma, { rows: ROWS });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  });

  it('REQ-M0-043 : p95 < 2 s sur 10 ans, ACL et facettes comprises', async () => {
    const permissions = new Set(['core.search.use', 'core.document.read', 'm1.case.read']);
    const ctx: RequestContext = {
      actor: { kind: 'user', id: randomUUID() as UUID, roles: [], permissions },
      locale: 'fr',
      correlationId: `perf-${randomUUID()}`,
    };
    const search = new PrismaSearchService({
      db: prisma,
      authz: {
        can: async (c, p) => c.actor.permissions.has(p),
        assert: async (c, p) => {
          if (!c.actor.permissions.has(p)) throw new BiovigilError('FORBIDDEN', 'errors.forbidden');
        },
      },
    });
    const report = await runSearchLoadTest(search, ctx, { iterations: 3 });
    console.info(
      `[M0-44] ${ROWS} entrées : p50 ${report.p50Ms} ms, p95 ${report.p95Ms} ms, max ${report.maxMs} ms`,
    );
    expect(report.perQuery[0]?.total).toBeGreaterThan(0);
    expect(report.passed).toBe(true);
    // Aucune entrée hors ACL : m4 et restricted_pii jamais renvoyés.
    const r = await search.search(ctx, { q: 'recall' }, { limit: 200 });
    expect(r.items.every((h) => h.source.module !== 'm4')).toBe(true);
    expect(r.facets.module?.some((f) => f.value === 'm4')).toBe(false);
  });
});
