// CHECK du DIN (M0 §5.2) et numérotation lisible biovigil_number (CLAUDE.md §3 : BIO-<TYPE>-AAAA-NNNNNN).
// REQ-M0-041 (numérotation des documents), REQ-M0-021 (intégrité des référentiels).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { BUSINESS_NUMBER_PATTERN, isValidDin } from '../src/index.js';
import {
  connect,
  createScratchDb,
  hasDatabase,
  migrateDeploy,
  pgError,
  uuid7,
  type ScratchDb,
} from './helpers.js';

describe('isValidDin', () => {
  it.each([
    ['99000001', true],
    ['9900000', false],
    ['990000011', false],
    ['9900000A', false],
    [' 9900001', false],
  ])('%s → %s', (din, ok) => {
    expect(isValidDin(din)).toBe(ok);
  });
});

describe.skipIf(!hasDatabase)('PostgreSQL : DIN et numérotation', () => {
  let db: ScratchDb;
  let c: pg.Client;
  let n = 0;

  beforeAll(async () => {
    db = await createScratchDb('din');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO products (id, brand_name, dosage_form, route, status, updated_at)
       VALUES ($1, 'Produit synthétique (test)', 'tablet', 'oral', 'development', now())`,
      [uuid7(1)],
    );
  });

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  const insertPresentation = (din: string | null) => {
    n += 1;
    return c.query(
      `INSERT INTO product_presentations (id, product_id, strength, din, din_status, updated_at)
       VALUES ($1, $2, $3, $4, 'pending', now())`,
      [uuid7(100 + n), uuid7(1), `${n} mg`, din],
    );
  };

  describe('CHECK du DIN', () => {
    it('accepte 8 chiffres et l’absence de DIN (statut pending)', async () => {
      await insertPresentation('99000001');
      await insertPresentation(null);
    });

    it.each(['9900002', '9900000X', 'ABCDEFGH', '9900 002'])('refuse « %s »', async (din) => {
      expect(await pgError(insertPresentation(din))).toContain(
        'product_presentations_din_format_chk',
      );
    });

    it('refuse 9 chiffres (longueur de colonne)', async () => {
      expect(await pgError(insertPresentation('990000021'))).toMatch(/too long/);
    });

    it('un DIN par teneur : doublon refusé', async () => {
      expect(await pgError(insertPresentation('99000001'))).toMatch(/unique|duplicate/i);
    });
  });

  describe('biovigil_number', () => {
    const next = async (sql: string, params: unknown[] = []): Promise<string> => {
      const { rows } = await c.query<{ v: string }>(`SELECT ${sql} AS v`, params);
      return rows[0]!.v;
    };

    it('numérote séquentiellement par préfixe et par année', async () => {
      expect(await next(`biovigil_number('ICSR', 2028)`)).toBe('BIO-ICSR-2028-000001');
      expect(await next(`biovigil_number('ICSR', 2028)`)).toBe('BIO-ICSR-2028-000002');
      expect(await next(`biovigil_number('ICSR', 2029)`)).toBe('BIO-ICSR-2029-000001');
      expect(await next(`biovigil_number('DOC', 2028)`)).toBe('BIO-DOC-2028-000001');
    });

    it('respecte la largeur demandée (BIO-IMP-AAAA-NNNN)', async () => {
      const v = await next(`biovigil_number('IMP', 2026, 4)`);
      expect(v).toBe('BIO-IMP-2026-0001');
      expect(v).toMatch(BUSINESS_NUMBER_PATTERN);
    });

    it('un ROLLBACK rend le numéro (aucun trou)', async () => {
      await c.query('BEGIN');
      expect(await next(`biovigil_number('TSK', 2027)`)).toBe('BIO-TSK-2027-000001');
      await c.query('ROLLBACK');
      expect(await next(`biovigil_number('TSK', 2027)`)).toBe('BIO-TSK-2027-000001');
    });

    it("prend l'année courante à l'heure de l'Est par défaut", async () => {
      const { rows } = await c.query<{ y: number }>(
        `SELECT extract(year FROM now() AT TIME ZONE 'America/Toronto')::int AS y`,
      );
      expect(await next(`biovigil_number('DSP')`)).toBe(`BIO-DSP-${rows[0]!.y}-000001`);
    });

    it('refuse un préfixe invalide', async () => {
      expect(await pgError(c.query(`SELECT biovigil_number('bio-x', 2026)`))).toContain(
        'BIOVIGIL_NUMBERING',
      );
    });

    it('est utilisable par biovigil_app, qui ne peut pas modifier les compteurs directement', async () => {
      await c.query('SET ROLE biovigil_app');
      try {
        expect(await next(`biovigil_number('PKG', 2026)`)).toBe('BIO-PKG-2026-000001');
        expect(await pgError(c.query(`UPDATE number_sequences SET last_value = 0`))).toMatch(
          /permission denied/,
        );
      } finally {
        await c.query('RESET ROLE');
      }
    });
  });
});
