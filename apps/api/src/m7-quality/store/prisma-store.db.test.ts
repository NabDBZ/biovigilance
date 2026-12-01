// M7-10 : dépôt PostgreSQL de M7 sur une base migrée — registre, version, matrice et barrière ;
// les contrôles SQL (VSR obligatoire pour « validated », aucune suppression) tiennent derrière
// le service. REQ-M7-001, REQ-M7-005. Données synthétiques.
import type { TxClient } from '@biovigil/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createMigratedDb,
  hasDatabase,
  pgError,
  type ScratchDb,
} from '../../m1-icsr/test-support/scratch-db.js';
import { ValidationService } from '../releases/validation.service.js';
import { CI_PERMISSIONS, candidate, syncSynth } from '../test-support/fixtures.js';
import { createM7TestBed, type M7TestBed } from '../test-support/setup.js';
import { PrismaM7Store } from './prisma-store.js';

describe.skipIf(!hasDatabase)('M7-10 PrismaM7Store (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let t: M7TestBed;

  beforeAll(async () => {
    db = await createMigratedDb('m7_store');
    prisma = new PrismaClient({ datasources: { db: { url: db.url } } });
    t = createM7TestBed();
    const store = new PrismaM7Store(prisma);
    const platform = {
      ...t.platform,
      transactions: {
        run: <T>(
          ctx: Parameters<typeof t.platform.transactions.run>[0],
          fn: (c: never) => Promise<T>,
        ) => prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient } as never)),
      },
    };
    (t as { validation: ValidationService }).validation = new ValidationService(platform, store);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.close();
  });

  it('@REQ-M7-001 registre, version et matrice persistés ; barrière fermée sans VSR', async () => {
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    const id = await candidate(t, '2.0.0');
    const snap = await t.validation.generateTraceability(ci, id);
    expect(snap.stats.covered).toBe(2);
    const gate = await t.validation.gate(ci, id);
    expect(gate.reasons).toEqual(['vsr_not_approved', 'efvp_not_approved']);
    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM m7_requirement WHERE spec_path = 'docs/specs/modules/M7_synth.md'`,
    );
    expect(rows[0]!.n).toBe('3');
    expect(
      await pgError(
        db.client.query(`UPDATE m7_release SET status = 'validated' WHERE id = $1`, [id]),
      ),
    ).toContain('m7_release_vsr_chk');
    expect(await pgError(db.client.query(`DELETE FROM m7_requirement`))).toMatch(/BIOVIGIL/);
  });

  it('@REQ-M7-005 deuxième synchronisation : aucun changement, tests stables', async () => {
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    const page = await t.validation.listRequirements(ci, {});
    expect(page.items.map((r) => [r.code, r.coverage])).toEqual([
      ['REQ-M7-001', 'covered'],
      ['REQ-M7-025', 'covered'],
      ['REQ-M7-099', 'uncovered'],
    ]);
  });
});
