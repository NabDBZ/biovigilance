// Double calcul indépendant SQL / TypeScript du rapport mensuel RSD (M4 §12-2, lot M4-28) sur un
// jeu de référence de 12 mois (mouvements pseudo-aléatoires déterministes, 2 présentations, tous
// les types de mouvements, bords de mois en heure de l'Est) dans une base PostgreSQL jetable.
// REQ-M4-050. Données 100 % synthétiques.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createScratchDb,
  hasDatabase,
  type ScratchDb,
} from '../../../../test/support/scratch-db.js';
import { newId } from '../../common/platform.js';
import { PrismaM4Store } from '../../store/prisma-store.js';
import { createM4TestBed } from '../../test-support/setup.js';
import { RsdMonthlyService } from './monthly.service.js';
import { compareMonthlyUnits, monthlyUnitsSql } from './sql-units.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(__dirname, '../../../../../../packages/db');
const FACILITY = '019acb00-0000-7000-9000-0000000a4f01' as UUID;
const TYPES = [
  'receipt',
  'return_in',
  'transfer_in',
  'import',
  'sale',
  'sample',
  'return_out',
  'transfer_out',
  'export',
  'destruction',
  'loss_explained',
  'loss_unexplained',
  'theft',
  'adjustment',
] as const;
const INBOUND = new Set(['receipt', 'return_in', 'transfer_in', 'import']);

/** Générateur congruentiel déterministe. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

describe.skipIf(!hasDatabase)('Rapport mensuel RSD — double calcul SQL / TS (12 mois)', () => {
  let db: ScratchDb;

  beforeAll(async () => {
    db = await createScratchDb('m4dual');
    for (const script of ['seed/synthetic/index.ts', 'seed/synthetic-cross/index.ts']) {
      await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), [script], {
        cwd: DB_PKG,
        env: { ...process.env, DATABASE_URL: db.url, NODE_ENV: 'test' },
      });
    }
  }, 180_000);
  afterAll(async () => {
    await db?.drop();
  });

  it('@REQ-M4-050 concordance des deux calculs pour chaque mois de 2027', async () => {
    const store = new PrismaM4Store(db.prisma);
    const t = createM4TestBed('2028-01-05T15:00:00Z');
    const monthly = new RsdMonthlyService(t.platform, store);
    const pres = await db.prisma.productPresentation.findMany({
      where: { din: { in: ['99000001', '99000002'] } },
    });
    expect(pres).toHaveLength(2);
    const next = rng(20_270_101);
    await db.prisma.$transaction(async (tx) => {
      const tctx = { tx } as unknown as TxRequestContext;
      const batchId = newId(t.clock);
      await store.insert(tctx, 'm4ImportBatch', {
        id: batchId,
        kind: 'stock_movements',
        source: 'erp_api',
        schemaVersion: 'm4-import/1.0',
        fileRef: null,
        sha256: 'a'.repeat(64),
        periodStart: '2027-01-01T00:00:00.000Z',
        periodEnd: '2027-12-31T00:00:00.000Z',
        periodClosed: true,
        facilityLicenceId: FACILITY,
        rowCount: 0,
        errorCount: 0,
        warningCount: 0,
        status: 'accepted',
        submittedById: '00000000-0000-7000-8000-000000000001' as UUID,
        acceptedById: null,
        acceptedAt: null,
        supersedesId: null,
        receivedAt: '2027-01-01T05:00:00.000Z',
      });
      let n = 0;
      for (const p of pres) {
        const lotId = newId(t.clock);
        await store.insert(tctx, 'm4Lot', {
          id: lotId,
          productPresentationId: p.id as UUID,
          lotNumber: `SYNTH-DUAL-${p.din}`,
          manufacturedAt: '2026-11-01',
          expiresAt: '2029-10-31',
          licensorPartnerId: null,
          qtyManufacturedOrImported: null,
        });
        // 2026-12 (ouverture) puis 12 mois ; heures choisies autour de minuit HE.
        for (let m = 0; m < 13; m++) {
          for (let k = 0; k < 9; k++) {
            const type = TYPES[Math.floor(next() * TYPES.length)]!;
            const qty = 1 + Math.floor(next() * 40);
            const year = m === 0 ? 2026 : 2027;
            const month = m === 0 ? 12 : m;
            const day = 1 + Math.floor(next() * 28);
            // 04 h 30 UTC = 23 h 30 HE (heure normale) la veille : bord de mois.
            const hour = next() < 0.3 ? 4 : 15;
            const at = new Date(Date.UTC(year, month - 1, day, hour, 30)).toISOString();
            n += 1;
            await store.insert(tctx, 'm4StockMovement', {
              id: newId(t.clock),
              batchId,
              erpMovementId: `DUAL-${n}`,
              type,
              occurredAt: at,
              facilityLicenceId: FACILITY,
              lotId,
              location: 'vault',
              qtyUnits: INBOUND.has(type) ? qty + 50 : -qty,
              qtyBase: null,
              customerId: null,
              isSample: type === 'sample',
              documentRef: null,
              writtenOrderRef: null,
              writtenOrderDate: null,
              correctionOfId: null,
            });
          }
        }
      }
    });
    for (let m = 1; m <= 12; m++) {
      const period = `2027-${String(m).padStart(2, '0')}`;
      const ts = await monthly.computeUnits(FACILITY, period);
      const sql = await monthlyUnitsSql(db.prisma, FACILITY, period);
      expect(compareMonthlyUnits(ts.lines, sql), period).toEqual([]);
      expect(sql.size).toBe(2);
    }
  }, 180_000);
});
