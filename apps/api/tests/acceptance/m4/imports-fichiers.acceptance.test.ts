// Tests d'acceptation M4 — imports de fichiers (lot M4-28). Titres identiques à
// `imports-fichiers.feature`. Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex } from '../../../src/m4-recalls/common/platform.js';
import { ImportService } from '../../../src/m4-recalls/imports/import.service.js';
import {
  SYNTH_DIN,
  SYNTH_LICENSOR,
  SYNTH_PRESENTATION,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const HEADER =
  'erp_movement_id,movement_type,occurred_at,facility_licence_number,din,lot_number,expiry_date,qty_units,location_from,location_to,customer_external_id,document_ref,written_order_ref,written_order_date,carrier,tracking_number,reason_code,correction_of';
const csvLine = (id: string, type: string, qty: number, extra = '') =>
  `${id},${type},2027-01-10T09:00:00-05:00,,${SYNTH_DIN},LF-1,2028-06-30,${qty},,,${extra},,${
    type === 'sale' ? 'WO-1' : ''
  },,,,,`;

function manifest(kind: string, bytes: Uint8Array, rowCount: number, over = {}) {
  return {
    schemaVersion: 'm4-import/1.0',
    kind,
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    periodClosed: false,
    rowCount,
    sha256: sha256Hex(bytes),
    ...over,
  };
}

/** Dépôt JSON (lignes) puis acceptation. */
async function json(t: M4TestBed, kind: string, rows: Record<string, unknown>[]) {
  const b = await t.imports.create(t.as('regulatory_affairs'), {
    kind,
    schemaVersion: 'm4-import/1.0',
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    periodClosed: false,
    sha256: sha256Hex(canonicalJson(rows)),
    rows,
  });
  return b;
}

describe('Fonctionnalité: Imports de fichiers et matérialisation', () => {
  it('@REQ-M4-014 @REQ-M4-054 Scénario: Fichier CSV avec manifeste, lignes en WORM, acceptation après redémarrage', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const text = [HEADER, csvLine('MV-F1', 'receipt', 100), csvLine('MV-F2', 'sale', -20, 'C-1')]
      .join('\n')
      .concat('\n');
    const bytes = new TextEncoder().encode(text);
    const b = await t.imports.createFromFile(t.as('regulatory_affairs'), {
      name: 'stock_movements_20270131_1.csv',
      bytes,
      manifest: manifest('stock_movements', bytes, 2),
    });
    expect(b.status).toBe('validating');
    expect(b.fileRef).toBeTruthy();
    expect(b.sha256).toBe(sha256Hex(bytes));
    // Lignes et fichier source verrouillés (WORM).
    const audit = t.core.audit.all().find((a) => a.action === 'import')!;
    expect(audit.metadata).toMatchObject({
      rowsFileId: b.fileRef,
      sourceFileId: expect.any(String),
    });
    // « Redémarrage » : un nouveau service sans cache relit les lignes depuis le stockage.
    const fresh = new ImportService(
      t.platform,
      t.store,
      t.shortages as unknown as ConstructorParameters<typeof ImportService>[2],
    );
    fresh.presentations = t.imports.presentations;
    const acc = await fresh.accept(t.as('qa'), b.id as UUID, {});
    expect(acc.status).toBe('accepted');
    expect(await t.store.find('m4StockMovement', { batchId: b.id as UUID })).toHaveLength(2);
  });

  it('@REQ-M4-014 Scénario: Fichier refusé si son empreinte ou son nombre de lignes diffère du manifeste', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const bytes = new TextEncoder().encode(`${HEADER}\n${csvLine('MV-H1', 'receipt', 10)}\n`);
    const bad = await t.imports.createFromFile(t.as('regulatory_affairs'), {
      name: 'stock_movements_20270131_2.csv',
      bytes,
      manifest: manifest('stock_movements', bytes, 3, { sha256: 'f'.repeat(64) }),
    });
    expect(bad.status).toBe('rejected');
    expect(bad.fileRef).toBeNull();
    const codes = (await t.imports.errors(t.as('qa'), bad.id as UUID)).map((e) => e.code);
    expect(codes).toEqual(expect.arrayContaining(['E_HASH_MISMATCH', 'E_MANIFEST_MISMATCH']));
  });

  it('@REQ-M4-021 Scénario: Prévisions du concédant, commandes en souffrance et inventaires matérialisés', async () => {
    const t = createM4TestBed('2027-02-01T15:00:00Z');
    const qa = t.as('qa');
    // Lot et client préalables.
    const mv = await json(t, 'stock_movements', [
      {
        erp_movement_id: 'MV-P1',
        movement_type: 'receipt',
        occurred_at: '2027-01-05T09:00:00-05:00',
        din: SYNTH_DIN,
        lot_number: 'LP-1',
        expiry_date: '2028-06-30',
        qty_units: 500,
      },
    ]);
    await t.imports.accept(qa, mv.id as UUID, {});
    const cust = await json(t, 'customers', [
      {
        customer_external_id: 'C-BO-1',
        customer_type: 'wholesaler',
        legal_name: 'Grossiste fictif',
        address: '1 rue Fictive, Montréal',
        province: 'QC',
        recall_contact_email: 'rappels@grossiste.example.test',
        active: true,
      },
    ]);
    await t.imports.accept(qa, cust.id as UUID, {});
    const supply = await json(t, 'licensor_supply', [
      {
        licensor_code: 'LIC-SYNTH',
        din: SYNTH_DIN,
        expected_receipt_week: '2027-02-08',
        qty_units: 300,
        status: 'confirmed',
      },
    ]);
    expect(supply.status).toBe('validating');
    await t.imports.accept(qa, supply.id as UUID, {});
    expect(
      await t.store.find('m4SupplyForecast', { productPresentationId: SYNTH_PRESENTATION }),
    ).toEqual([expect.objectContaining({ licensorPartnerId: SYNTH_LICENSOR, qtyUnits: 300 })]);
    const bo = await json(t, 'backorders', [
      {
        as_of: '2027-01-31',
        din: SYNTH_DIN,
        customer_external_id: 'C-BO-1',
        qty_units_backordered: 40,
        order_date: '2027-01-20',
      },
    ]);
    await t.imports.accept(qa, bo.id as UUID, {});
    expect(
      await t.store.find('m4Backorder', { productPresentationId: SYNTH_PRESENTATION }),
    ).toHaveLength(1);
    const inv = await json(t, 'inventory_snapshot', [
      {
        as_of: '2027-01-31',
        din: SYNTH_DIN,
        lot_number: 'LP-1',
        location: 'available',
        qty_units: 500,
        is_physical_count: true,
      },
    ]);
    await t.imports.accept(qa, inv.id as UUID, {});
    const snaps = await t.store.find('m4InventorySnapshot', { batchId: inv.id as UUID });
    // Inventaire importé : consigné, jamais retenu comme inventaire physique signé.
    expect(snaps).toEqual([expect.objectContaining({ isPhysicalCount: false })]);
    expect(await t.store.find('m4InventoryLine', { snapshotId: snaps[0]!.id })).toEqual([
      expect.objectContaining({ qtyPhysical: 500 }),
    ]);
    const unknown = await json(t, 'licensor_supply', [
      {
        licensor_code: 'LIC-INCONNU',
        din: SYNTH_DIN,
        expected_receipt_week: '2027-02-15',
        qty_units: 10,
        status: 'planned',
      },
    ]);
    expect(unknown.status).toBe('rejected');
  });
});
