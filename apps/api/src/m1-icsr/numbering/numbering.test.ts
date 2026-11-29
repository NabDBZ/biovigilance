// M1-17 : numérotation BIO-ICSR-AAAA-NNNNNN par biovigil_number() (PostgreSQL), C.1.1 et C.1.8.1.
// REQ-M1-037. Base jetable migrée depuis 0001_core.
import type { TxRequestContext } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb, hasDatabase, type ScratchDb } from '../test-support/scratch-db.js';
import {
  InMemoryNumberAllocator,
  SAFETY_REPORT_ID_PATTERN,
  SqlNumberAllocator,
  safetyReportIdFor,
  worldwideUidFor,
} from './numbering.js';

const tctx = {} as TxRequestContext;

describe('M1-17 identifiants dérivés', () => {
  it('@REQ-M1-037 dérive C.1.1 sans tiret dans le segment entreprise', () => {
    expect(safetyReportIdFor('BIO-ICSR-2027-000123')).toBe('CA-BIOMED-2027000123');
    expect(SAFETY_REPORT_ID_PATTERN.test(safetyReportIdFor('BIO-ICSR-2028-999999'))).toBe(true);
    expect(() => safetyReportIdFor('BIO-ICSR-27-1')).toThrow();
  });

  it('@REQ-M1-037 conserve C.1.8.1 reçu d’un partenaire, sinon reprend C.1.1', () => {
    expect(worldwideUidFor('CA-BIOMED-2027000123', 'IN-SYNTHPHARMA-0042')).toBe(
      'IN-SYNTHPHARMA-0042',
    );
    expect(worldwideUidFor('CA-BIOMED-2027000123', '  ')).toBe('CA-BIOMED-2027000123');
    expect(worldwideUidFor('CA-BIOMED-2027000123')).toBe('CA-BIOMED-2027000123');
  });

  it('numérote en mémoire par préfixe et année, et rend le numéro à l’annulation', async () => {
    const rollbacks: (() => void)[] = [];
    const n = new InMemoryNumberAllocator((_t, fn) => rollbacks.push(fn));
    expect(await n.next(tctx, 'ICSR', 2027)).toBe('BIO-ICSR-2027-000001');
    expect(await n.next(tctx, 'ICSR', 2027)).toBe('BIO-ICSR-2027-000002');
    expect(await n.next(tctx, 'INT', 2027)).toBe('BIO-INT-2027-000001');
    expect(await n.next(tctx, 'ICSR', 2028)).toBe('BIO-ICSR-2028-000001');
    rollbacks.at(-1)!();
    expect(await n.next(tctx, 'ICSR', 2028)).toBe('BIO-ICSR-2028-000001');
  });
});

describe.skipIf(!hasDatabase)('M1-17 numérotation par biovigil_number (PostgreSQL)', () => {
  let db: ScratchDb;
  beforeAll(async () => {
    db = await createMigratedDb('numbering');
  });
  afterAll(async () => {
    await db?.close();
  });

  it('attribue des numéros consécutifs sans trou, rendus par un ROLLBACK', async () => {
    const alloc = new SqlNumberAllocator(() => db.client);
    expect(await alloc.next(tctx, 'ICSR', 2027)).toBe('BIO-ICSR-2027-000001');
    await db.client.query('BEGIN');
    expect(await alloc.next(tctx, 'ICSR', 2027)).toBe('BIO-ICSR-2027-000002');
    await db.client.query('ROLLBACK');
    expect(await alloc.next(tctx, 'ICSR', 2027)).toBe('BIO-ICSR-2027-000002');
    expect(await alloc.next(tctx, 'INT', 2027)).toBe('BIO-INT-2027-000001');
    expect(safetyReportIdFor(await alloc.next(tctx, 'ICSR', 2028))).toBe('CA-BIOMED-2028000001');
  });
});
