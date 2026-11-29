// M7-03 : schéma Prisma de la Loi 25 — migration rejouée sur une base jetable.
// REQ-M7-039 (registre conservé ≥ 5 ans), REQ-M7-040 (communication hors Québec : EFVP approuvée
// et entente écrite), REQ-M7-036 (EFVP approuvée : responsable consulté, signature), PII chiffrées
// (colonnes Bytes). Données 100 % synthétiques (préfixe SYNTH).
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

const REF = { po: uuid7(0x7201), ver: uuid7(0x7203) } as const;
let counter = 0x7b00;
const nextId = () => uuid7((counter += 1));

describe.skipIf(!hasDatabase)('M7-03 Prisma : Loi 25 (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  beforeAll(async () => {
    db = await createScratchDb('m7_privacy');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-m7-po', 'synth-po@exemple.test', 'SYNTH RP', now())`,
      [REF.po],
    );
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('stocke les textes libres d’un incident en octets (PII chiffrées par l’application)', async () => {
    const { rows } = await c.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
        WHERE table_name = 'm7_privacy_incident'
          AND column_name IN ('info_description', 'circumstances', 'risk_assessment', 'measures')`,
    );
    expect(rows.map((r) => r.data_type)).toEqual(['bytea', 'bytea', 'bytea', 'bytea']);
  });

  it('REQ-M7-039 : le registre est conservé au moins 5 ans après la prise de connaissance', async () => {
    const insert = (until: string) =>
      c.query(
        `INSERT INTO m7_privacy_incident (id, number, info_description, circumstances, aware_at,
           retention_until, reported_by_id, updated_at)
         VALUES ($1, $2, '\\x00', '\\x00', '2026-12-01T15:00:00Z', $3, $4, now())`,
        [nextId(), `BIO-INC-RP-2026-${String(counter).slice(-3)}`, until, REF.po],
      );
    expect(await pgError(insert('2031-11-30'))).toContain('m7_privacy_incident_retention_chk');
    await insert('2031-12-01');
  });

  it('REQ-M7-040 @REQ-M7-036 : un flux hors Québec n’est actif qu’avec une EFVP approuvée', async () => {
    const efvp = nextId();
    await c.query(
      `INSERT INTO m7_privacy_impact_assessment (id, number, trigger, subject_ref, data_categories,
         destinations, risks, measures, updated_at)
       VALUES ($1, 'BIO-EFVP-2026-001', 'outside_quebec', 'SYNTH SDEA', '{health}', '{Inde}', '[]', '[]', now())`,
      [efvp],
    );
    expect(
      await pgError(
        c.query(`UPDATE m7_privacy_impact_assessment SET status = 'approved' WHERE id = $1`, [
          efvp,
        ]),
      ),
    ).toContain('m7_privacy_impact_assessment_approved_chk');
    const transfer = (status: string) =>
      c.query(
        `INSERT INTO m7_cross_border_transfer (id, destination, purpose, efvp_id, agreement_doc_version_id,
           active_from, status, updated_at)
         VALUES ($1, 'Inde', 'SDEA', $2, $3, '2026-12-01', $4, now())`,
        [nextId(), efvp, REF.ver, status],
      );
    expect(await pgError(transfer('active'))).toContain('M7_ART17_EFVP_REQUIRED');
  });
});
