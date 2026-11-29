// Tests d'acceptation M4 — pipeline d'import (lot M4-04). Titres identiques à `imports.feature`.
// Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex } from '../../../src/m4-recalls/common/platform.js';
import { SYNTH_DIN, createM4TestBed } from '../../../src/m4-recalls/test-support/setup.js';

const mv = (over: Record<string, string | number> = {}) => ({
  erp_movement_id: `MV-${Math.random().toString(36).slice(2, 8)}`,
  movement_type: 'receipt',
  occurred_at: '2027-01-10T09:00:00-05:00',
  din: SYNTH_DIN,
  lot_number: 'LOXY-9',
  expiry_date: '2028-06-30',
  qty_units: 100,
  ...over,
});

function body(rows: Record<string, unknown>[], sha?: string) {
  return {
    kind: 'stock_movements',
    schemaVersion: 'm4-import/1.0',
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    periodClosed: false,
    sha256: sha ?? sha256Hex(canonicalJson(rows)),
    rows,
  };
}

describe('Fonctionnalité: Imports de stocks et de ventes', () => {
  it('@REQ-M4-061 Scénario: Vente importée sans commande écrite signalée', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const rows = [mv(), mv({ movement_type: 'sale', qty_units: -10, customer_external_id: 'C-1' })];
    const b = await t.imports.create(t.as('regulatory_affairs'), body(rows));
    expect(b.status).toBe('validating');
    const errors = await t.imports.errors(t.as('qa'), b.id);
    expect(errors.map((e) => e.code)).toEqual(['W_MISSING_WRITTEN_ORDER']);
    expect(b.warningCount).toBe(1);
  });

  it('@REQ-M4-014 @REQ-M4-054 Scénario: Intégrité des imports : rejet complet, hachage, idempotence, acceptation', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    // Solde négatif : rejet du lot en entier
    const neg = await t.imports.create(
      ra,
      body([mv(), mv({ movement_type: 'adjustment', qty_units: -150 })]),
    );
    expect(neg.status).toBe('rejected');
    expect((await t.imports.errors(ra, neg.id)).map((e) => e.code)).toContain('E_NEGATIVE_BALANCE');
    // Hachage incohérent
    const bad = await t.imports.create(ra, body([mv()], 'f'.repeat(64)));
    expect((await t.imports.errors(ra, bad.id)).map((e) => e.code)).toContain('E_HASH_MISMATCH');
    // DIN inconnu
    const din = await t.imports.create(ra, body([mv({ din: '99999999' })]));
    expect((await t.imports.errors(ra, din.id)).map((e) => e.code)).toContain('E_UNKNOWN_DIN');
    // Dépôt idempotent puis acceptation
    const rows = [
      mv({ erp_movement_id: 'MV-OK-1' }),
      mv({
        erp_movement_id: 'MV-OK-2',
        movement_type: 'sale',
        qty_units: -30,
        written_order_ref: 'WO-1',
        customer_external_id: 'C-1',
      }),
    ];
    const a = await t.imports.create(ra, body(rows));
    const again = await t.imports.create(ra, body(rows));
    expect(again.id).toBe(a.id);
    const acc = await t.imports.accept(t.as('qa'), a.id, {});
    expect(acc.status).toBe('accepted');
    expect(await t.store.find('m4StockMovement', { batchId: a.id })).toHaveLength(2);
    const sale = (await t.store.find('m4StockMovement', { erpMovementId: 'MV-OK-2' }))[0]!;
    expect(sale.qtyBase).toBe('-300.000000');
    expect(t.core.events.published('supply.import.batch_accepted')).toHaveLength(1);
    // Absence de vente : surveillance mise à jour depuis la dernière vente importée.
    expect((await t.store.find('m4NoSaleWatch'))[0]?.lastSaleAt).toBe('2027-01-10');
  });
});
