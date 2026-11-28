import { describe, expect, it } from 'vitest';
import {
  M4_IMPORT_COLUMNS,
  M4_IMPORT_KINDS,
  M4_IMPORT_ROW_SCHEMAS,
  checkM4ImportHeader,
  m4CustomerRowSchema,
  m4ImportManifestSchema,
  m4InventorySnapshotRowSchema,
  m4StockMovementRowSchema,
  parseM4ImportFileName,
} from '../../src/m4/index.js';

const HASH = 'ab'.repeat(32);

const manifest = {
  schemaVersion: 'm4-import/1.0',
  kind: 'stock_movements',
  periodStart: '2027-01-01',
  periodEnd: '2027-01-31T23:59:00-05:00',
  periodClosed: true,
  facilityLicenceNumber: 'RSD-12345',
  rowCount: 2,
  sha256: HASH,
};

const movement = {
  erp_movement_id: 'MV-0001',
  movement_type: 'sale',
  occurred_at: '2027-01-10T09:00:00-05:00',
  facility_licence_number: 'RSD-12345',
  din: '02345678',
  lot_number: 'L2027A',
  expiry_date: '2028-06-30',
  qty_units: '-10',
  location_from: 'vault',
  location_to: '',
  customer_external_id: 'C-100',
  document_ref: 'INV-55',
  written_order_ref: 'WO-9',
  written_order_date: '2027-01-09',
  carrier: '',
  tracking_number: '',
  reason_code: '',
  correction_of: '',
};

describe('contrat d’import M4 (§11.3) : manifeste et nom de fichier', () => {
  it('accepte un manifeste conforme', () => {
    expect(m4ImportManifestSchema.safeParse(manifest).success).toBe(true);
  });

  it('refuse version, hachage, période inversée, clôture hors stocks et champ inconnu', () => {
    const bad = (patch: Record<string, unknown>) =>
      m4ImportManifestSchema.safeParse({ ...manifest, ...patch }).success;
    expect(bad({ schemaVersion: 'm4-import/2.0' })).toBe(false);
    expect(bad({ sha256: 'xyz' })).toBe(false);
    expect(bad({ periodStart: '2027-02-01', periodEnd: '2027-01-31' })).toBe(false);
    expect(bad({ kind: 'sales' })).toBe(false);
    expect(bad({ extra: 1 })).toBe(false);
    expect(bad({ rowCount: -1 })).toBe(false);
  });

  it('décompose un nom de fichier conforme et refuse les autres', () => {
    expect(parseM4ImportFileName('stock_movements_20270131_1.csv')).toEqual({
      kind: 'stock_movements',
      date: '2027-01-31',
      seq: 1,
      format: 'csv',
      manifestName: 'stock_movements_20270131_1.csv.manifest.json',
    });
    expect(parseM4ImportFileName('sales_20270230_1.csv')).toBeUndefined();
    expect(parseM4ImportFileName('unknown_20270131_1.csv')).toBeUndefined();
    expect(parseM4ImportFileName('sales_20270131_1.xlsx')).toBeUndefined();
  });
});

describe('contrat d’import M4 (§11.3) : colonnes', () => {
  it('déclare les colonnes des 7 fichiers ; PII seulement dans customers', () => {
    expect(Object.keys(M4_IMPORT_ROW_SCHEMAS).sort()).toEqual([...M4_IMPORT_KINDS].sort());
    const required = M4_IMPORT_COLUMNS.stock_movements.filter((c) => c.required).map((c) => c.name);
    expect(required).toEqual([
      'erp_movement_id',
      'movement_type',
      'occurred_at',
      'din',
      'lot_number',
      'expiry_date',
      'qty_units',
    ]);
    const pii = Object.values(M4_IMPORT_COLUMNS)
      .flat()
      .filter((c) => c.pii)
      .map((c) => c.name);
    expect(pii).toEqual(['contact_name', 'contact_email']);
  });

  it('accepte une ligne CSV de mouvement (chaînes, cellules vides) et convertit la quantité', () => {
    const r = m4StockMovementRowSchema.safeParse(movement);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.qty_units).toBe(-10);
      expect(r.data.location_to).toBeUndefined();
    }
  });

  it('refuse quantité nulle, DIN invalide, client manquant pour une vente et colonne inconnue', () => {
    const bad = (patch: Record<string, unknown>) =>
      m4StockMovementRowSchema.safeParse({ ...movement, ...patch }).success;
    expect(bad({ qty_units: '0' })).toBe(false);
    expect(bad({ qty_units: '1.5' })).toBe(false);
    expect(bad({ din: '123' })).toBe(false);
    expect(bad({ customer_external_id: '' })).toBe(false);
    expect(bad({ movement_type: 'teleport' })).toBe(false);
    expect(bad({ occurred_at: '2027-01-10 09:00' })).toBe(false);
    expect(bad({ unknown_col: 'x' })).toBe(false);
    expect(bad({ movement_type: 'receipt', customer_external_id: '' })).toBe(true);
  });

  it('valide une ligne JSON Lines typée (inventaire) et une ligne clients', () => {
    expect(
      m4InventorySnapshotRowSchema.safeParse({
        as_of: '2027-01-31',
        din: '02345678',
        lot_number: 'L2027A',
        location: 'vault',
        qty_units: 120,
        is_physical_count: true,
      }).success,
    ).toBe(true);
    expect(
      m4CustomerRowSchema.safeParse({
        customer_external_id: 'C-100',
        customer_type: 'pharmacy',
        legal_name: 'Pharmacie Exemple inc.',
        address: '1 rue Fictive, Montréal',
        province: 'QC',
        recall_contact_email: 'rappels@example.test',
        active: 'true',
      }).success,
    ).toBe(true);
    expect(
      m4CustomerRowSchema.safeParse({
        customer_external_id: 'C-100',
        customer_type: 'pharmacy',
        legal_name: 'X',
        address: 'Y',
        province: 'XX',
        recall_contact_email: 'pas-un-courriel',
        active: 'oui',
      }).success,
    ).toBe(false);
  });

  it('vérifie l’en-tête CSV : colonnes inconnues, manquantes et en double', () => {
    expect(checkM4ImportHeader('demand_forecast', ['din', 'week_start', 'qty_units'])).toEqual({
      unknown: [],
      missing: [],
      duplicated: [],
    });
    expect(checkM4ImportHeader('demand_forecast', ['din', 'din', 'foo'])).toEqual({
      unknown: ['foo'],
      missing: ['week_start', 'qty_units'],
      duplicated: ['din'],
    });
  });
});
