/**
 * `pnpm --filter @biovigil/tools-perf perf:search -- --rows 200000` : charge le jeu synthétique
 * de 10 ans dans la base de `DATABASE_URL` (base **jetable** seulement : refus si elle contient
 * déjà des entrées d'index), exécute le test de charge et imprime le rapport JSON.
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { BiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { PrismaSearchService } from '@biovigil/search';
import { seedSearchDataset } from './dataset.js';
import { runSearchLoadTest } from './load-test.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL est obligatoire (base jetable migrée).');
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const existing = await db.searchEntry.count();
    if (existing > 0)
      throw new Error('La base contient déjà des entrées d’index : base jetable exigée.');
    const rows = Number(arg('rows') ?? 200_000);
    const t0 = Date.now();
    await seedSearchDataset(db, { rows });
    const permissions = new Set(['core.search.use', 'core.document.read', 'm1.case.read']);
    const ctx: RequestContext = {
      actor: { kind: 'user', id: randomUUID() as UUID, roles: [], permissions },
      locale: 'fr',
      correlationId: `perf-${randomUUID()}`,
    };
    const search = new PrismaSearchService({
      db,
      authz: {
        can: async (c, p) => c.actor.permissions.has(p),
        assert: async (c, p) => {
          if (!c.actor.permissions.has(p)) throw new BiovigilError('FORBIDDEN', 'errors.forbidden');
        },
      },
    });
    const report = await runSearchLoadTest(search, ctx, {
      iterations: Number(arg('iterations') ?? 10),
    });
    process.stdout.write(
      `${JSON.stringify({ rows, seedMs: Date.now() - t0, ...report }, null, 2)}\n`,
    );
    if (!report.passed) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

void main();
