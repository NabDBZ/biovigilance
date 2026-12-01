// M7-01 : schéma Prisma de la validation — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M7-001 (barrière : pas de version validée sans VSR approuvé), REQ-M7-005 (preuves de
// validation en ajout seulement), REQ-M7-022 (ALCOA+ : aucune suppression physique).
// Données 100 % synthétiques (préfixe SYNTH).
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

const REF = { qa: uuid7(0x7001), runner: uuid7(0x7002) } as const;
let counter = 0x7900;
const nextId = () => uuid7((counter += 1));
const SHA1 = 'a'.repeat(40);

export const M7_VALIDATION_TABLES = [
  'm7_access_review',
  'm7_audit_trail_review',
  'm7_backup_restore_test',
  'm7_change_request',
  'm7_connector_qualification',
  'm7_periodic_review',
  'm7_release',
  'm7_requirement',
  'm7_risk_assessment',
  'm7_system_inventory_item',
  'm7_test_case',
  'm7_test_execution',
  'm7_traceability_snapshot',
  'm7_user_requirement',
];

describe.skipIf(!hasDatabase)('M7-01 Prisma : validation (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  async function release(version: string): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m7_release (id, version, commit_sha, image_digests, updated_at) VALUES ($1, $2, $3, '{}', now())`,
      [id, version, SHA1],
    );
    return id;
  }

  beforeAll(async () => {
    db = await createScratchDb('m7_validation');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
         ($1, 'https://login.example.test', 'synth-m7-qa', 'synth-qa@exemple.test', 'SYNTH QA', now()),
         ($2, 'https://login.example.test', 'synth-m7-run', 'synth-run@exemple.test', 'SYNTH Run', now())`,
      [REF.qa, REF.runner],
    );
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('crée les tables de validation de M7', async () => {
    const { rows } = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'm7\\_%'`,
    );
    const names = rows.map((r) => r.table_name);
    for (const t of M7_VALIDATION_TABLES) expect(names, t).toContain(t);
  });

  it('REQ-M7-001 : une version ne passe à « validated » qu’avec un VSR approuvé', async () => {
    const id = await release('1.4.0');
    const msg = await pgError(
      c.query(`UPDATE m7_release SET status = 'validated' WHERE id = $1`, [id]),
    );
    expect(msg).toContain('m7_release_vsr_chk');
  });

  it('REQ-M7-005 : une exécution de test est en ajout seulement (seule la revue est consignée)', async () => {
    const rel = await release('1.5.0');
    const tc = nextId();
    await c.query(
      `INSERT INTO m7_test_case (id, key, type, file_path, title, req_codes, updated_at)
       VALUES ($1, 'synth.feature::Scénario', 'acceptance', 'synth.feature', 'Scénario', '{REQ-M7-001}', now())`,
      [tc],
    );
    const ex = nextId();
    await c.query(
      `INSERT INTO m7_test_execution (id, test_case_id, release_id, environment, result, executed_at,
         executed_by_id, commit_sha, evidence_refs)
       VALUES ($1, $2, $3, 'ci', 'pass', now(), $4, $5, '{}')`,
      [ex, tc, rel, REF.runner, SHA1],
    );
    expect(
      await pgError(c.query(`UPDATE m7_test_execution SET result = 'fail' WHERE id = $1`, [ex])),
    ).toContain('BIOVIGIL_APPEND_ONLY');
    expect(
      await pgError(
        c.query(`UPDATE m7_test_execution SET reviewed_by_id = $2 WHERE id = $1`, [ex, REF.runner]),
      ),
    ).toContain('m7_test_execution_review_chk');
    await c.query(`UPDATE m7_test_execution SET reviewed_by_id = $2 WHERE id = $1`, [ex, REF.qa]);
  });

  it('REQ-M7-022 : aucune suppression physique', async () => {
    const id = await release('1.6.0');
    expect(await pgError(c.query(`DELETE FROM m7_release WHERE id = $1`, [id]))).toMatch(
      /BIOVIGIL|interdit|forbid/i,
    );
  });

  it('contrôle le format des REQ et la cohérence du retrait', async () => {
    const insert = (code: string, status: string, withdrawn: boolean) =>
      c.query(
        `INSERT INTO m7_requirement (code, module, text, basis, source_url, status, spec_path,
           spec_git_blob, first_seen_at, last_changed_at, withdrawn_at)
         VALUES ($1, 'm7', 'SYNTH', 'SYNTH', 'https://exemple.test', $2::"M7ReqStatus",
           'docs/specs/modules/M7.md', $3, now(), now(), $4)`,
        [code, status, SHA1, withdrawn ? new Date() : null],
      );
    expect(await pgError(insert('REQ-X-1', 'confirmed', false))).toContain(
      'm7_requirement_code_chk',
    );
    expect(await pgError(insert('REQ-M7-900', 'withdrawn', false))).toContain(
      'm7_requirement_withdrawn_chk',
    );
    await insert('REQ-M7-901', 'confirmed', false);
  });
});
