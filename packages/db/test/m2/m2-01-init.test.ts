// M2-01 : schéma Prisma de M2 — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M2-002 (aucun chevauchement de périodes), REQ-M2-012 (aucune suppression physique, 25 ans),
// REQ-M2-013 (instantané immuable), REQ-M2-023 (hors portée motivé), REQ-M2-022 (autorités).
// Données 100 % synthétiques (préfixe SYNTH).
import { PrismaClient } from '@prisma/client';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { M2_SEED_AUTHORITIES, seedM2 } from '../../seed/m2/index.js';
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
  substance: uuid7(0x2001),
  user: uuid7(0x2002),
  schedule: uuid7(0x2003),
  file: uuid7(0x2004),
} as const;
let counter = 0x2900;
const nextId = () => uuid7((counter += 1));

const TABLES = [
  'm2_reference_date',
  'm2_reporting_schedule',
  'm2_exposure_dataset',
  'm2_periodic_report',
  'm2_compilation_snapshot',
  'm2_hc_request',
  'm2_signal',
  'm2_signal_action',
  'm2_detection_rule',
  'm2_detection_run',
  'm2_safety_meeting',
  'm2_foreign_authority',
  'm2_foreign_watch_run',
  'm2_foreign_watch_item',
  'm2_foreign_action',
  'm2_significant_change_notice',
  'm2_risk_management_plan',
  'm2_safety_concern',
  'm2_rmp_commitment',
  'm2_risk_communication',
];

describe.skipIf(!hasDatabase)('M2-01 Prisma : rapports et signaux (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;
  let n = 0;

  async function insertReport(start: string, end: string, status = 'scheduled'): Promise<string> {
    const id = nextId();
    n += 1;
    await c.query(
      `INSERT INTO m2_periodic_report (id, number, type, schedule_id, substance_id, format,
         period_start, period_end, status, language, updated_at)
       VALUES ($1, $2, 'asr', $3, $4, 'pbrer', $5, $6, $7::"M2ReportStatus", 'fr', now())`,
      [
        id,
        `BIO-ASR-2027-${String(n).padStart(4, '0')}`,
        REF.schedule,
        REF.substance,
        start,
        end,
        status,
      ],
    );
    return id;
  }

  beforeAll(async () => {
    db = await createScratchDb('m2_init');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at)
       VALUES ($1, 'SYNTH-méthylphénidate', 'SYNTH-methylphenidate', 'none', 'none', now())`,
      [REF.substance],
    );
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-m2', 'synth-m2@exemple.test', 'SYNTH PV', now())`,
      [REF.user],
    );
    await c.query(
      `INSERT INTO file_objects (id, bucket, object_key, size_bytes, mime, sha256, uploaded_by)
       VALUES ($1, 'synth', 'synth/expo.csv', 10, 'text/csv', $2, $3)`,
      [REF.file, 'c'.repeat(64), REF.user],
    );
    await c.query(
      `INSERT INTO m2_reporting_schedule (id, substance_id, product_ids, presentation_ids, anchor,
         anchor_date, first_period_start, updated_at)
       VALUES ($1, $2, '{}', '{}', 'ibd', '1998-06-15', '2027-02-01', now())`,
      [REF.schedule, REF.substance],
    );
  }, 180_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('crée les 20 tables de M2 (sans toucher aux tables des autres modules)', async () => {
    const { rows } = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'm2\\_%'`,
    );
    expect(rows.map((r) => r.table_name).sort()).toEqual([...TABLES].sort());
  });

  it('clés étrangères SQL vers le socle (substances, file_objects)', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m2_reference_date (id, substance_id, updated_at) VALUES ($1, $2, now())`,
        [nextId(), nextId()],
      ),
    );
    expect(msg).toContain('m2_reference_date_substance_id_xfk');
    const msg2 = await pgError(
      c.query(
        `INSERT INTO m2_exposure_dataset (id, substance_id, period_start, period_end, region, source,
           method, assumptions, source_attachment_id)
         VALUES ($1, $2, '2027-01-01', '2027-12-31', 'CA', 'manual', 'units_only', 'SYNTH', $3)`,
        [nextId(), REF.substance, nextId()],
      ),
    );
    expect(msg2).toContain('m2_exposure_dataset_source_attachment_id_xfk');
  });

  it('REQ-M2-034 : méthode et limites obligatoires, période ordonnée', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m2_exposure_dataset (id, substance_id, period_start, period_end, region, source,
           method, assumptions, source_attachment_id)
         VALUES ($1, $2, '2027-01-01', '2027-12-31', 'CA', 'manual', 'units_only', '  ', $3)`,
        [nextId(), REF.substance, REF.file],
      ),
    );
    expect(msg).toContain('m2_exposure_dataset_assumptions_chk');
    const msg2 = await pgError(
      c.query(
        `INSERT INTO m2_exposure_dataset (id, substance_id, period_start, period_end, region, source,
           method, assumptions, source_attachment_id)
         VALUES ($1, $2, '2027-12-31', '2027-01-01', 'CA', 'manual', 'units_only', 'SYNTH', $3)`,
        [nextId(), REF.substance, REF.file],
      ),
    );
    expect(msg2).toContain('m2_exposure_dataset_period_chk');
  });

  it('REQ-M2-002 : aucun chevauchement de périodes dans un calendrier', async () => {
    await insertReport('2027-02-01', '2027-06-14');
    await insertReport('2027-06-15', '2028-06-14');
    const msg = await pgError(insertReport('2028-06-01', '2029-05-31'));
    expect(msg).toContain('M2_PERIOD_OVERLAP');
    // Une période annulée n'occupe plus sa place.
    await insertReport('2028-06-01', '2029-05-31', 'cancelled');
  });

  it('REQ-M2-003 : un rapport final porte sa version signée et sa conclusion', async () => {
    const msg = await pgError(insertReport('2031-06-15', '2032-06-14', 'final'));
    expect(msg).toContain('m2_periodic_report_final_chk');
  });

  it('REQ-M2-023 : hors portée seulement avec motif et justification', async () => {
    const [auth] = (
      await c.query<{ id: string }>(
        `INSERT INTO m2_foreign_authority (id, code, name, country, method, hc_list_version, updated_at)
         VALUES ($1, 'SYNTHA', 'SYNTH authority', 'US', 'manual_web_review', '2026-10-01', now()) RETURNING id`,
        [nextId()],
      )
    ).rows;
    const insert = (reason: string | null, rationale: string | null) =>
      c.query(
        `INSERT INTO m2_foreign_action (id, number, authority_id, part, action_type, title, country,
           substance_id, awareness_at, awareness_source, applicability, out_of_scope_reason,
           out_of_scope_rationale, updated_at)
         VALUES ($1, $2, $3, 'A', 'risk_communication', 'SYNTH', 'US', $4, now(), 'watch_run',
           'out_of_scope', $5::"M2OutOfScopeReason", $6, now())`,
        [
          nextId(),
          `BIO-FA-2027-${String((counter += 1) % 10000).padStart(4, '0')}`,
          auth!.id,
          REF.substance,
          reason,
          rationale,
        ],
      );
    expect(await pgError(insert(null, null))).toContain('m2_foreign_action_out_of_scope_chk');
    await insert('different_active_ingredient', 'SYNTH : ingrédient actif différent');
  });

  it('REQ-M2-022 : cycle de veille de 72 h au plus ; désactivation justifiée', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m2_foreign_authority (id, code, name, country, method, check_every_hours, hc_list_version, updated_at)
         VALUES ($1, 'SYNTHB', 'SYNTH', 'US', 'rss', 96, '2026-10-01', now())`,
        [nextId()],
      ),
    );
    expect(msg).toContain('m2_foreign_authority_cycle_chk');
    const msg2 = await pgError(
      c.query(
        `INSERT INTO m2_foreign_authority (id, code, name, country, method, active, hc_list_version, updated_at)
         VALUES ($1, 'SYNTHC', 'SYNTH', 'US', 'rss', false, '2026-10-01', now())`,
        [nextId()],
      ),
    );
    expect(msg2).toContain('m2_foreign_authority_inactive_chk');
  });

  it('REQ-M2-013 : instantané de compilation immuable', async () => {
    const reportId = await insertReport('2029-06-15', '2030-06-14');
    const id = nextId();
    await c.query(
      `INSERT INTO m2_compilation_snapshot (id, report_id, created_by_id, m1_query, m1_case_ids,
         interval_case_count, cumulative_case_count, tabulations, special_situations,
         exposure_dataset_ids, literature_summary, signals_summary, foreign_actions_summary,
         meddra_version, sha256)
       VALUES ($1, $2, $3, '{}', '{}', 0, 0, '{}', '{}', '{}', '{}', '{}', '{}', '29.1', $4)`,
      [id, reportId, REF.user, 'd'.repeat(64)],
    );
    expect(
      await pgError(
        c.query(`UPDATE m2_compilation_snapshot SET interval_case_count = 1 WHERE id = $1`, [id]),
      ),
    ).toContain('BIOVIGIL_APPEND_ONLY');
  });

  it('REQ-M2-012 : aucune suppression physique des tables m2_*', async () => {
    const { rows } = await c.query<{ tgname: string }>(
      `SELECT tgname FROM pg_trigger WHERE tgname LIKE 'm2\\_%\\_no\\_delete'`,
    );
    expect(rows.map((r) => r.tgname).sort()).toEqual(TABLES.map((t) => `${t}_no_delete`).sort());
    for (const t of ['m2_periodic_report', 'm2_foreign_authority', 'm2_reporting_schedule']) {
      expect(await pgError(c.query(`DELETE FROM "${t}"`)), t).toContain('BIOVIGIL_APPEND_ONLY');
    }
    for (const t of TABLES) {
      expect(await pgError(c.query(`TRUNCATE "${t}" CASCADE`)), t).toContain(
        'BIOVIGIL_APPEND_ONLY',
      );
    }
  });

  it('amorçage idempotent des autorités étrangères', async () => {
    const prisma = new PrismaClient({ datasources: { db: { url: db.url } } });
    try {
      const before = await prisma.m2ForeignAuthority.count();
      const first = await seedM2(prisma);
      const second = await seedM2(prisma);
      expect(first.authorities - before).toBe(M2_SEED_AUTHORITIES.length);
      expect(second.authorities).toBe(first.authorities);
      const vet = await prisma.m2ForeignAuthority.findUnique({ where: { code: 'VMD' } });
      expect(vet?.humanDrugs).toBe(false);
      expect(vet?.active).toBe(true);
    } finally {
      await prisma.$disconnect();
    }
  });
});
