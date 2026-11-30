// M8-02 : schéma Prisma des statistiques — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M8-001 (aucune PII : canari sur les colonnes), REQ-M8-003 (une seule version approuvée,
// définition approuvée immuable), REQ-M8-005 (instantané gelé immuable), REQ-M8-010 (exports et
// lectures en ajout seulement). Données 100 % synthétiques.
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

const HASH = 'a'.repeat(64);
let counter = 0x8900;
const nextId = () => uuid7((counter += 1));

export const M8_TABLES = [
  'm8_aggregate_pull',
  'm8_entity_state',
  'm8_exec_report',
  'm8_export',
  'm8_fact_daily',
  'm8_metric_definition',
  'm8_snapshot',
];

describe.skipIf(!hasDatabase)('M8-02 Prisma : statistiques (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;
  let user: string;

  beforeAll(async () => {
    db = await createScratchDb('m8_02');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    user = nextId();
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-m8', 'synth-m8@exemple.test', 'SYNTH M8', now())`,
      [user],
    );
  }, 180_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  const definition = (id: string, code: string, version: number, status: string) =>
    c.query(
      `INSERT INTO m8_metric_definition (id, code, version, title_key, description_fr, description_en,
         formula, source_kind, source_ref, period_kind, exclusions, unit, dimensions, owner_role,
         status, hash_sha256, updated_at)
       VALUES ($1, $2, $3, 't', 'd', 'd', '{}', 'aggregate_api', '{m1.cases}', 'month', '{}', 'count',
         '{}', 'qa', $4, $5, now())`,
      [id, code, version, status, HASH],
    );

  const snapshot = (id: string, number: string, status: string, payload: string | null) =>
    c.query(
      `INSERT INTO m8_snapshot (id, number, title, kind, filters, period_from, period_to, as_of,
         audience, small_cell_threshold, status, frozen_payload, definitions_manifest, hash_sha256,
         created_by, updated_at)
       VALUES ($1, $2, 'SYNTH', 'committee', '{}', '2027-01-01', '2027-01-31', now(), 'internal', 5,
         $3, $4, $5, $6, $7, now())`,
      [id, number, status, payload, payload ? '[]' : null, payload ? HASH : null, user],
    );

  it('crée les sept tables du module', async () => {
    const { rows } = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name LIKE 'm8\\_%' ORDER BY 1`,
    );
    expect(rows.map((r) => r.table_name)).toEqual(M8_TABLES);
  });

  it('REQ-M8-001 : aucune colonne ne porte de donnée personnelle', async () => {
    const { rows } = await c.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_name LIKE 'm8\\_%'
          AND column_name ~* '(name|email|courriel|phone|address|birth|patient|reporter|nom_|prenom)'
          AND column_name NOT IN ('display_name')`,
    );
    // `title`/`code` ne sont pas des noms de personne ; aucune colonne ne correspond au motif PII.
    expect(rows).toEqual([]);
    const bytes = await c.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name LIKE 'm8\\_%' AND data_type = 'bytea'`,
    );
    expect(bytes.rowCount).toBe(0);
  });

  it('REQ-M8-003 : une seule version approuvée active par code', async () => {
    await definition(nextId(), 'KPI-M8-001', 1, 'approved');
    await definition(nextId(), 'KPI-M8-001', 2, 'draft');
    expect(await pgError(definition(nextId(), 'KPI-M8-001', 3, 'approved'))).toContain(
      'm8_metric_definition_one_approved',
    );
    expect(await pgError(definition(nextId(), 'KPI-M8-001', 1, 'draft'))).toContain(
      'm8_metric_definition_code_version_key',
    );
    expect(await pgError(definition(nextId(), 'KPI-X', 1, 'draft'))).toContain(
      'm8_metric_definition_checks',
    );
  });

  it('REQ-M8-003 : une définition approuvée est immuable (retrait seulement)', async () => {
    const id = nextId();
    await definition(id, 'KPI-M8-002', 1, 'approved');
    expect(
      await pgError(
        c.query(`UPDATE m8_metric_definition SET formula = '{"x":1}' WHERE id = $1`, [id]),
      ),
    ).toContain('BIOVIGIL_M8_IMMUTABLE');
    expect(
      await pgError(
        c.query(`UPDATE m8_metric_definition SET status = 'draft' WHERE id = $1`, [id]),
      ),
    ).toContain('BIOVIGIL_M8_IMMUTABLE');
    expect(
      await pgError(c.query(`DELETE FROM m8_metric_definition WHERE id = $1`, [id])),
    ).toContain('BIOVIGIL_M8_IMMUTABLE');
    await c.query(`UPDATE m8_metric_definition SET status = 'retired' WHERE id = $1`, [id]);
    expect(
      await pgError(
        c.query(`UPDATE m8_metric_definition SET status = 'approved' WHERE id = $1`, [id]),
      ),
    ).toContain('BIOVIGIL_M8_IMMUTABLE');
  });

  it('REQ-M8-005 : le contenu d’un instantané gelé est immuable, sans suppression', async () => {
    const draft = nextId();
    await snapshot(draft, 'BIO-STAT-2027-000001', 'draft', null);
    await c.query(`UPDATE m8_snapshot SET title = 'SYNTH 2' WHERE id = $1`, [draft]);
    // Le gel exige contenu, définitions et empreinte.
    expect(
      await pgError(c.query(`UPDATE m8_snapshot SET status = 'frozen' WHERE id = $1`, [draft])),
    ).toContain('m8_snapshot_checks');
    await c.query(
      `UPDATE m8_snapshot SET status = 'frozen', frozen_payload = '{"v":1}', definitions_manifest = '[]',
         hash_sha256 = $2 WHERE id = $1`,
      [draft, HASH],
    );
    for (const sql of [
      `UPDATE m8_snapshot SET frozen_payload = '{"v":2}' WHERE id = $1`,
      `UPDATE m8_snapshot SET hash_sha256 = '${'b'.repeat(64)}' WHERE id = $1`,
      `UPDATE m8_snapshot SET filters = '{"x":1}' WHERE id = $1`,
      `DELETE FROM m8_snapshot WHERE id = $1`,
    ]) {
      expect(await pgError(c.query(sql, [draft])), sql).toContain('BIOVIGIL_M8_IMMUTABLE');
    }
    // Le cycle de vie (signature, remplacement) reste permis.
    await c.query(`UPDATE m8_snapshot SET status = 'signed' WHERE id = $1`, [draft]);
    expect(await pgError(snapshot(nextId(), 'BIO-STAT-27-1', 'draft', null))).toContain(
      'm8_snapshot_checks',
    );
  });

  it('REQ-M8-009 : un seul rapport mensuel actif par mois, sans suppression', async () => {
    const snap = nextId();
    await snapshot(snap, 'BIO-STAT-2027-000002', 'draft', null);
    const report = (id: string, month: string, status: string) =>
      c.query(
        `INSERT INTO m8_exec_report (id, period_month, snapshot_id, status, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [id, month, snap, status],
      );
    const first = nextId();
    await report(first, '2027-01', 'draft');
    expect(await pgError(report(nextId(), '2027-01', 'draft'))).toContain(
      'm8_exec_report_one_active_per_month',
    );
    expect(await pgError(report(nextId(), '2027-13', 'draft'))).toContain('m8_exec_report_checks');
    await c.query(`UPDATE m8_exec_report SET status = 'superseded' WHERE id = $1`, [first]);
    await report(nextId(), '2027-01', 'draft');
    expect(await pgError(c.query(`DELETE FROM m8_exec_report WHERE id = $1`, [first]))).toContain(
      'BIOVIGIL_M8_IMMUTABLE',
    );
    expect(
      await pgError(
        c.query(`UPDATE m8_exec_report SET period_month = '2027-02' WHERE id = $1`, [first]),
      ),
    ).toContain('BIOVIGIL_M8_IMMUTABLE');
  });

  it('REQ-M8-010 : lectures d’agrégats en ajout seulement ; faits idempotents par événement', async () => {
    const pull = nextId();
    await c.query(
      `INSERT INTO m8_aggregate_pull (id, source_module, endpoint, params_hash, as_of, status, row_count)
       VALUES ($1, 'm4', 'sales', $2, now(), 'succeeded', 3)`,
      [pull, HASH],
    );
    expect(
      await pgError(c.query(`UPDATE m8_aggregate_pull SET row_count = 4 WHERE id = $1`, [pull])),
    ).toContain('BIOVIGIL_APPEND_ONLY');
    expect(await pgError(c.query(`TRUNCATE m8_aggregate_pull CASCADE`))).toContain(
      'BIOVIGIL_APPEND_ONLY',
    );
    const event = nextId();
    const fact = () =>
      c.query(
        `INSERT INTO m8_fact_daily (id, fact_kind, day, dimension_key, value_num, source_event_id, as_of)
         VALUES ($1, 'ev.safety.signal.opened', '2027-01-05', '{}', 1, $2, now())`,
        [nextId(), event],
      );
    await fact();
    expect(await pgError(fact())).toContain('m8_fact_daily_event_once');
    // Un fait lu par agrégat peut être reconstruit : pas d'unicité sur `pull_id`.
    for (let i = 0; i < 2; i++) {
      await c.query(
        `INSERT INTO m8_fact_daily (id, fact_kind, day, dimension_key, value_num, pull_id, as_of)
         VALUES ($1, 'm4.sales', '2027-01-05', '{}', 1, $2, now())`,
        [nextId(), pull],
      );
    }
  });

  it('état d’entité : une ligne par entité', async () => {
    const entity = nextId();
    const state = () =>
      c.query(
        `INSERT INTO m8_entity_state (id, entity_kind, entity_id, state, opened_at, updated_at)
         VALUES ($1, 'signal', $2, 'open', now(), now())`,
        [nextId(), entity],
      );
    await state();
    expect(await pgError(state())).toContain('m8_entity_state_entity_kind_entity_id_key');
  });
});
