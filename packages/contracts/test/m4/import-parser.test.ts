// M4-03 : analyseur CSV/JSONL du contrat d'import (M4 §11.3), codes d'erreur sans PII, conversion
// exacte en mg (§11.3 « Conversion », QO-35 : unités et mg). Données synthétiques.
import { describe, expect, it } from 'vitest';
import {
  M4CsvSyntaxError,
  m4QtyBaseMg,
  m4SumDecimals,
  parseCsv,
  parseM4ImportCsv,
  parseM4ImportJsonl,
} from '../../src/m4/index.js';

const HEADER =
  'erp_movement_id,movement_type,occurred_at,facility_licence_number,din,lot_number,expiry_date,qty_units,location_from,location_to,customer_external_id,document_ref,written_order_ref,written_order_date,carrier,tracking_number,reason_code,correction_of';
const line = (over: Partial<Record<string, string>> = {}) => {
  const base: Record<string, string> = {
    erp_movement_id: 'MV-1',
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
    document_ref: '"INV-55, ligne 2"',
    written_order_ref: 'WO-9',
    written_order_date: '2027-01-09',
    carrier: '',
    tracking_number: '',
    reason_code: '',
    correction_of: '',
    ...over,
  };
  return HEADER.split(',')
    .map((h) => base[h] ?? '')
    .join(',');
};

describe('parseCsv (RFC 4180)', () => {
  it('guillemets, virgules et sauts de ligne dans une cellule ; CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","l1\nl2"\r\n"q""q",\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'l1\nl2'],
      ['q"q', ''],
    ]);
  });

  it('refuse le BOM, un guillemet non fermé ou mal placé', () => {
    expect(() => parseCsv('﻿a,b')).toThrow(M4CsvSyntaxError);
    expect(() => parseCsv('a,"b')).toThrow(M4CsvSyntaxError);
    expect(() => parseCsv('a,b"c"')).toThrow(M4CsvSyntaxError);
  });
});

describe('parseM4ImportCsv (stock_movements)', () => {
  it('@REQ-M4-014 accepte un fichier valide (cellule entre guillemets avec virgule)', () => {
    const r = parseM4ImportCsv('stock_movements', `${HEADER}\n${line()}\n`);
    expect(r.rejected).toBe(false);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.data).toMatchObject({ qty_units: -10, document_ref: 'INV-55, ligne 2' });
  });

  it('rejette le lot en entier : quantité nulle, DIN invalide, client manquant (sans valeur)', () => {
    const r = parseM4ImportCsv(
      'stock_movements',
      [
        HEADER,
        line(),
        line({ qty_units: '0' }),
        line({ din: 'X1' }),
        line({ customer_external_id: '' }),
      ].join('\n'),
    );
    expect(r.rejected).toBe(true);
    const codes = r.issues.map((i) => `${i.rowNumber}:${i.code}`);
    expect(codes).toContain('3:E_ZERO_QTY');
    expect(codes).toContain('4:E_UNKNOWN_DIN');
    expect(codes.some((c) => c.startsWith('5:'))).toBe(true);
    expect(JSON.stringify(r.issues)).not.toContain('X1');
  });

  it('en-tête invalide, syntaxe invalide, cellules en trop', () => {
    expect(parseM4ImportCsv('stock_movements', 'foo,bar\n1,2').issues[0]!.code).toBe(
      'E_HEADER_INVALID',
    );
    expect(parseM4ImportCsv('stock_movements', '').rejected).toBe(true);
    expect(parseM4ImportCsv('stock_movements', `${HEADER}\n"x`).issues[0]!.code).toBe(
      'E_HEADER_INVALID',
    );
    const extra = parseM4ImportCsv('stock_movements', `${HEADER}\n${line()},en-trop`);
    expect(extra.rejected).toBe(true);
  });
});

describe('parseM4ImportJsonl', () => {
  it('valide des lignes typées et signale une ligne invalide', () => {
    const ok = JSON.stringify({ din: '02345678', week_start: '2027-01-04', qty_units: 120 });
    const r = parseM4ImportJsonl('demand_forecast', `${ok}\n\n[1]\n{bad`);
    expect(r.rows).toHaveLength(1);
    expect(r.issues.map((i) => i.rowNumber)).toEqual([3, 4]);
    expect(r.rejected).toBe(true);
  });
});

describe('conversion en mg (QO-35 : unités et mg)', () => {
  it('produit exact à 6 décimales, signe conservé ; somme exacte', () => {
    expect(m4QtyBaseMg(30, '10')).toBe('300.000000');
    expect(m4QtyBaseMg(-3, '0.1')).toBe('-0.300000');
    expect(m4QtyBaseMg(7, '2.333333')).toBe('16.333331');
    expect(m4SumDecimals(['0.1', '0.2', '-0.3'])).toBe('0.000000');
    expect(() => m4QtyBaseMg(1.5, '1')).toThrow(RangeError);
    expect(() => m4QtyBaseMg(1, '1.1234567')).toThrow(RangeError);
  });
});
