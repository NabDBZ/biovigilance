// Amorçage synthétique : idempotent, exécutable deux fois, sans aucune donnée réelle (CLAUDE.md §2, §4).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { organizations, products, roles, substances, users } from '../seed/synthetic/data.js';
import {
  connect,
  createScratchDb,
  hasDatabase,
  migrateDeploy,
  runSeed,
  type ScratchDb,
} from './helpers.js';

const TABLES = [
  'organizations',
  'partners',
  'substances',
  'products',
  'product_substances',
  'product_presentations',
  'roles',
  'users',
  'user_role_assignments',
  'persons',
  'person_regulatory_roles',
] as const;

describe('jeu synthétique (statique)', () => {
  it('contient les 10 produits du contexte Biomed et les 11 rôles RBAC', () => {
    expect(products).toHaveLength(10);
    expect(roles).toHaveLength(11);
    expect(new Set(products.map((p) => p.brandName)).size).toBe(10);
  });

  it('n’utilise que des DIN fictifs « 99 » + 6 chiffres', () => {
    const dins = products.flatMap((p) => p.presentations.map((x) => x.din));
    expect(dins.length).toBeGreaterThanOrEqual(10);
    for (const din of dins) expect(din).toMatch(/^99\d{6}$/);
    expect(new Set(dins).size).toBe(dins.length);
  });

  it('n’utilise que le domaine réservé example.test et des libellés marqués « test » ou « synthétique »', () => {
    for (const u of users) {
      expect(u.email).toMatch(/@example\.test$/);
      expect(u.displayName).toMatch(/fictif/);
    }
    for (const o of organizations) expect(o.legalName).toMatch(/synthétique|Fictif|Fictive/);
  });

  it('classe chaque substance selon le RSD', () => {
    expect(substances.find((s) => s.innEn === 'oxycodone')?.rsdSchedule).toBe('annex1_narcotic');
    expect(substances.find((s) => s.innEn === 'methylphenidate')?.rsdSchedule).toBe(
      'annex2_part1_controlled',
    );
    expect(substances.find((s) => s.innEn === 'testosterone')?.rsdSchedule).toBe(
      'annex2_part3_anabolic',
    );
    expect(substances.find((s) => s.innEn === 'semaglutide')?.rsdSchedule).toBe('none');
  });
});

describe.skipIf(!hasDatabase)('seed:synthetic (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  const counts = async (): Promise<Record<string, number>> => {
    const out: Record<string, number> = {};
    for (const t of TABLES) {
      const { rows } = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${t}`);
      out[t] = Number(rows[0]!.n);
    }
    return out;
  };

  beforeAll(async () => {
    db = await createScratchDb('seed');
    await migrateDeploy(db.url);
    c = await connect(db.url);
  });

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('s’exécute deux fois avec le même résultat (idempotent)', async () => {
    await runSeed(db.url);
    const first = await counts();
    const snapshot = await c.query(`SELECT id, updated_at FROM product_presentations ORDER BY id`);
    await runSeed(db.url);
    expect(await counts()).toEqual(first);
    const again = await c.query(`SELECT id, updated_at FROM product_presentations ORDER BY id`);
    expect(again.rows).toEqual(snapshot.rows);
    expect(first).toMatchObject({ products: 10, roles: 11, substances: 11, users: 10 });
  });

  it('ne crée aucun événement d’audit ni aucune donnée de cas', async () => {
    const { rows } = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM audit_events`);
    expect(Number(rows[0]!.n)).toBe(0);
  });

  it('rattache la buprénorphine/naloxone à ses deux substances', async () => {
    const { rows } = await c.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM product_substances ps JOIN products p ON p.id = ps.product_id
        WHERE p.brand_name = 'Bio-Buprénorphine/naloxone'`,
    );
    expect(Number(rows[0]!.n)).toBe(2);
  });

  it('donne au DIN fictif 99000001 la présentation « Bio-Méthylphénidate ER 36 mg » (M0 §13)', async () => {
    const { rows } = await c.query<{ brand_name: string; strength: string }>(
      `SELECT p.brand_name, pp.strength FROM product_presentations pp JOIN products p ON p.id = pp.product_id
        WHERE pp.din = '99000001'`,
    );
    expect(rows).toEqual([{ brand_name: 'Bio-Méthylphénidate ER', strength: '36 mg' }]);
  });
});
