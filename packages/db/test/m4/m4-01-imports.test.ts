// M4-01 : schéma des imports de M4 — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M4-014 (dossiers de vente), REQ-M4-054 (registres vérifiables, immuables), §12-4 (intégrité
// des imports : hachage unique, immuabilité des mouvements par déclencheur). Données synthétiques.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDatabase, pgError } from '../helpers.js';
import { openM4Db, type M4Db } from './fixtures.js';

const SHA = (c: string) => c.repeat(64);

describe.skipIf(!hasDatabase)('M4-01 Prisma : imports (PostgreSQL)', () => {
  let t: M4Db;
  let batchId: string;
  let lotId: string;
  let customerId: string;
  let movementId: string;

  beforeAll(async () => {
    t = await openM4Db('01');
    batchId = t.next();
    lotId = t.next();
    customerId = t.next();
    movementId = t.next();
    await t.c.query(
      `INSERT INTO m4_import_batch (id, kind, source, schema_version, sha256, period_start, period_end,
         row_count, submitted_by_id, facility_licence_id)
       VALUES ($1, 'stock_movements', 'manual_upload', 'm4-import/1.0', $2, '2027-01-01T05:00Z',
         '2027-01-31T05:00Z', 1, $3, $4)`,
      [batchId, SHA('a'), t.userId, t.licenceId],
    );
    await t.c.query(
      `INSERT INTO m4_lot (id, product_presentation_id, lot_number, expires_at) VALUES ($1, $2, 'SYNTH-L123', '2028-12-31')`,
      [lotId, t.presentationId],
    );
    await t.c.query(
      `INSERT INTO m4_customer (id, external_id, type, legal_name, address, province)
       VALUES ($1, 'SYNTH-C1', 'wholesaler', 'Grossiste fictif', '0, voie fictive', 'QC')`,
      [customerId],
    );
    await t.c.query(
      `INSERT INTO m4_stock_movement (id, batch_id, erp_movement_id, type, occurred_at, lot_id, qty_units, customer_id)
       VALUES ($1, $2, 'ERP-1', 'sale', '2027-01-10T15:00Z', $3, -10, $4)`,
      [movementId, batchId, lotId, customerId],
    );
  });

  afterAll(async () => {
    await t?.close();
  });

  it('crée les 11 tables de M4-01', async () => {
    const r = await t.c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name LIKE 'm4\\_%' AND table_name IN
       ('m4_import_batch','m4_import_error','m4_customer','m4_lot','m4_stock_movement','m4_inventory_snapshot',
        'm4_inventory_line','m4_supply_forecast','m4_demand_forecast','m4_backorder')`,
    );
    expect(r.rows[0]!.n).toBe(10);
  });

  it('@REQ-M4-054 mouvement immuable : UPDATE et DELETE refusés par le déclencheur', async () => {
    expect(
      await pgError(
        t.c.query(`UPDATE m4_stock_movement SET qty_units = -9 WHERE id = $1`, [movementId]),
      ),
    ).toContain('M4_IMMUTABLE');
    expect(
      await pgError(t.c.query(`DELETE FROM m4_stock_movement WHERE id = $1`, [movementId])),
    ).toContain('M4_IMMUTABLE');
  });

  it('correction par mouvement inverse (correction_of_id) ; doublon (erp_movement_id, type) refusé', async () => {
    await t.c.query(
      `INSERT INTO m4_stock_movement (id, batch_id, erp_movement_id, type, occurred_at, lot_id, qty_units, customer_id, correction_of_id)
       VALUES ($1, $2, 'ERP-1-C', 'sale', '2027-01-11T15:00Z', $3, 10, $4, $5)`,
      [t.next(), batchId, lotId, customerId, movementId],
    );
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_stock_movement (id, batch_id, erp_movement_id, type, occurred_at, lot_id, qty_units)
           VALUES ($1, $2, 'ERP-1', 'sale', '2027-01-10T15:00Z', $3, -1)`,
          [t.next(), batchId, lotId],
        ),
      ),
    ).toContain('m4_stock_movement_erp_movement_id_type_key');
  });

  it('quantité nulle refusée ; lot vers un DIN inconnu refusé (clé étrangère SQL vers core)', async () => {
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_stock_movement (id, batch_id, erp_movement_id, type, occurred_at, lot_id, qty_units)
           VALUES ($1, $2, 'ERP-0', 'receipt', '2027-01-10T15:00Z', $3, 0)`,
          [t.next(), batchId, lotId],
        ),
      ),
    ).toContain('m4_stock_movement_qty_nonzero_chk');
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_lot (id, product_presentation_id, lot_number, expires_at) VALUES ($1, $2, 'X', '2028-01-01')`,
          [t.next(), t.next()],
        ),
      ),
    ).toContain('m4_lot_product_presentation_id_xfk');
  });

  it('lot d’import : hachage unique ; seuls le statut et l’acceptation changent ; aucune suppression', async () => {
    expect(
      await pgError(
        t.c.query(
          `INSERT INTO m4_import_batch (id, kind, source, schema_version, sha256, period_start, period_end, row_count, submitted_by_id)
           VALUES ($1, 'sales', 'sftp_file', 'm4-import/1.0', $2, '2027-01-01T05:00Z', '2027-01-31T05:00Z', 1, $3)`,
          [t.next(), SHA('a'), t.userId],
        ),
      ),
    ).toContain('m4_import_batch_sha256_key');
    await t.c.query(
      `UPDATE m4_import_batch SET status = 'accepted', accepted_by_id = $2, accepted_at = now() WHERE id = $1`,
      [batchId, t.userId],
    );
    expect(
      await pgError(
        t.c.query(`UPDATE m4_import_batch SET sha256 = $2 WHERE id = $1`, [batchId, SHA('b')]),
      ),
    ).toContain('M4_IMMUTABLE');
    expect(
      await pgError(t.c.query(`DELETE FROM m4_import_batch WHERE id = $1`, [batchId])),
    ).toContain('M4_IMMUTABLE');
  });
});
