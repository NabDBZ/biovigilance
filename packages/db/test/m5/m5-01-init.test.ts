// M5-01 : schéma Prisma de M5 — migration rejouée depuis 0001_core sur une base jetable.
// Contraintes : clés étrangères vers le socle, double vérification du référentiel (REQ-M5-028),
// une seule référence gelée par scénario (§3.3), PII chiffrées (§5.2), suppression logique
// seulement (CLAUDE.md §2), registres en ajout seulement. Données 100 % synthétiques (SYNTH).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  connect,
  createScratchDb,
  hasDatabase,
  migrateDeploy,
  pgError,
  uuid7,
  type ScratchDb,
} from '../helpers.js';

const REF = {
  ra: uuid7(0x5001),
  qa: uuid7(0x5002),
  product: uuid7(0x5101),
} as const;
let counter = 0x5900;
const nextId = () => uuid7((counter += 1));

const TABLE_COUNT = 36;

describe.skipIf(!hasDatabase)('M5-01 Prisma : veille et homologations (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  async function insertFee(opts: { proposedBy: string; verifiedBy?: string; version?: number }) {
    const id = nextId();
    await c.query(
      `INSERT INTO m5_fee_schedule (id, code, version, label_fr, label_en, amount_cad, unit, effective_from,
         source_url, verification, proposed_by_id, verified_by_id, verified_at)
       VALUES ($1, 'SYNTH_FEE', $2, 'Frais SYNTH', 'SYNTH fee', 100, 'per_submission', '2026-04-01',
         'https://exemple.test/frais', 'to_confirm', $3, $4, CASE WHEN $4::uuid IS NULL THEN NULL ELSE now() END)`,
      [id, opts.version ?? 1, opts.proposedBy, opts.verifiedBy ?? null],
    );
    return id;
  }

  async function insertBaseline(version: number, status: string): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m5_baseline (id, scenario, name, version, status, day0, frozen_at)
       VALUES ($1, 'D', 'SYNTH D', $2, $3::"M5BaselineStatus", '2026-12-01',
         CASE WHEN $3 = 'frozen' THEN now() ELSE NULL END)`,
      [id, version, status],
    );
    return id;
  }

  beforeAll(async () => {
    db = await createScratchDb('m5_init');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
         ($1, 'https://login.example.test', 'synth-m5-ra', 'synth-ra@exemple.test', 'SYNTH RA', now()),
         ($2, 'https://login.example.test', 'synth-m5-qa', 'synth-qa@exemple.test', 'SYNTH QA', now())`,
      [REF.ra, REF.qa],
    );
    await c.query(
      `INSERT INTO products (id, brand_name, dosage_form, route, status, updated_at)
       VALUES ($1, 'Produit SYNTH', 'tablet', 'oral', 'development', now())`,
      [REF.product],
    );
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('crée les 36 tables de M5 (préfixe m5_)', async () => {
    const { rows } = await c.query<{ n: string }>(
      `SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'm5\\_%'`,
    );
    expect(Number(rows[0]!.n)).toBe(TABLE_COUNT);
  });

  it('clés étrangères SQL vers le socle (regulatory_authorizations, products)', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m5_authorization_detail (id, authorization_id, subtype, authority, updated_at)
         VALUES ($1, $2, 'admin_submission_loa', 'HC_PDD', now())`,
        [nextId(), nextId()],
      ),
    );
    expect(msg).toContain('m5_authorization_detail_authorization_id_xfk');
    const msg2 = await pgError(
      c.query(
        `INSERT INTO m5_licensor_deal (id, candidate_name, product_id, updated_at) VALUES ($1, 'SYNTH', $2, now())`,
        [nextId(), nextId()],
      ),
    );
    expect(msg2).toContain('m5_licensor_deal_product_id_xfk');
  });

  it('REQ-M5-028 : la 2e personne qui vérifie diffère de l’auteur', async () => {
    const msg = await pgError(insertFee({ proposedBy: REF.ra, verifiedBy: REF.ra }));
    expect(msg).toContain('m5_fee_schedule_four_eyes_chk');
    await insertFee({ proposedBy: REF.ra, verifiedBy: REF.qa, version: 2 });
    const dup = await pgError(insertFee({ proposedBy: REF.ra, version: 2 }));
    expect(dup).toMatch(/unique|duplicate|dupliqu/i);
  });

  it('une seule référence gelée par scénario', async () => {
    await insertBaseline(1, 'frozen');
    const msg = await pgError(insertBaseline(2, 'frozen'));
    expect(msg).toContain('m5_baseline_one_frozen_per_scenario');
    await insertBaseline(3, 'draft');
  });

  it('PII des contacts : aucune valeur en clair', async () => {
    const deal = nextId();
    await c.query(
      `INSERT INTO m5_licensor_deal (id, candidate_name, product_id, updated_at) VALUES ($1, 'SYNTH Concédant', $2, now())`,
      [deal, REF.product],
    );
    const msg = await pgError(
      c.query(
        `INSERT INTO m5_deal_contact (id, deal_id, full_name) VALUES ($1, $2, 'Nom en clair')`,
        [nextId(), deal],
      ),
    );
    expect(msg).toContain('m5_deal_contact_pii_encrypted_chk');
    await c.query(
      `INSERT INTO m5_deal_contact (id, deal_id, full_name) VALUES ($1, $2, 'pii:v1:SYNTHCHIFFRE')`,
      [nextId(), deal],
    );
    // Abandon sans motif refusé
    const ab = await pgError(
      c.query(`UPDATE m5_licensor_deal SET stage = 'abandoned' WHERE id = $1`, [deal]),
    );
    expect(ab).toContain('m5_licensor_deal_chk');
  });

  it('aucune suppression physique ; exécutions de VAN en ajout seulement', async () => {
    const run = nextId();
    await c.query(
      `INSERT INTO m5_npv_run (id, model_version, inputs, outputs, base_npv, delta_vs_reference, created_by)
       VALUES ($1, 'synth@0', '{}', '{}', 1.0, 0, 'system')`,
      [run],
    );
    expect(await pgError(c.query(`DELETE FROM m5_npv_run WHERE id = $1`, [run]))).toContain(
      'suppression physique interdite',
    );
    expect(
      await pgError(c.query(`UPDATE m5_npv_run SET base_npv = 2 WHERE id = $1`, [run])),
    ).toContain('ajout seulement');
  });

  it('dépendance d’un jalon sur lui-même refusée', async () => {
    const b = await insertBaseline(4, 'draft');
    const m = nextId();
    await c.query(
      `INSERT INTO m5_milestone (id, baseline_id, plan_code, name, base_end_month, base_end_date, source_ref, updated_at)
       VALUES ($1, $2, 'D01', 'SYNTH', 1, '2026-12-31', 'synth', now())`,
      [m, b],
    );
    const msg = await pgError(
      c.query(`INSERT INTO m5_milestone_dependency (milestone_id, depends_on_id) VALUES ($1, $1)`, [
        m,
      ]),
    );
    expect(msg).toContain('m5_milestone_dependency_self_chk');
  });
});
