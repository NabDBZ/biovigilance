// IA-01 lot L4 : exécutions et sections du pipeline de génération — migration rejouée depuis
// 0001_core sur une base jetable. Sections IA en liste fermée, une exécution active par rapport,
// progression d'état contrôlée (état terminal figé, colonnes figées), sections en ajout seulement,
// aucune suppression physique, aucune colonne de texte envoyé ni PII. Données 100 % synthétiques.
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

const H = 'c'.repeat(64);
let counter = 0xa1400;
const nextId = () => uuid7((counter += 1));

describe.skipIf(!hasDatabase)('IA-01 L4 Prisma : exécutions et sections (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;
  const ref = {
    user: nextId(),
    substance: nextId(),
    report: nextId(),
    report2: nextId(),
    snap: nextId(),
  };

  beforeAll(async () => {
    db = await createScratchDb('ia_l4');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-ia4', 'synth-ia4@exemple.test', 'SYNTH IA', now())`,
      [ref.user],
    );
    await c.query(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at)
       VALUES ($1, 'velquorastat', 'velquorastat', 'none', 'none', now())`,
      [ref.substance],
    );
    for (const [id, n] of [
      [ref.report, 1],
      [ref.report2, 2],
    ] as const) {
      await c.query(
        `INSERT INTO m2_periodic_report (id, number, type, substance_id, format, period_start,
           period_end, status, language, updated_at)
         VALUES ($1, $2, 'asr', $3, 'hc_asr', '2025-01-01', '2025-12-31', 'compiled', 'fr', now())`,
        [id, `BIO-ASR-2026-000${n}`, ref.substance],
      );
    }
    await c.query(
      `INSERT INTO m2_compilation_snapshot (id, report_id, created_by_id, m1_query, m1_case_ids,
         interval_case_count, cumulative_case_count, tabulations, special_situations,
         exposure_dataset_ids, literature_summary, signals_summary, foreign_actions_summary,
         meddra_version, sha256)
       VALUES ($1, $2, $3, '{}', '{}', 0, 0, '{}', '{}', '{}', '{}', '{}', '{}', '27.1', $4)`,
      [ref.snap, ref.report, ref.user, H],
    );
  }, 180_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  const run = (
    id: string,
    o: { report?: string; kind?: string; sections?: string; hint?: string | null } = {},
  ) =>
    c.query(
      `INSERT INTO ai_draft_run (id, report_id, snapshot_id, snapshot_sha256, kind, sections,
         excluded_source_ids, requested_by, provider, model_id, prompt_version, prompts_sha256,
         regeneration_hint_sha256)
       VALUES ($1, $2, $3, $4, $5, $6::text[], '{}', $7, 'fake', '', 'asr-hc-v1', $4, $8)`,
      [
        id,
        o.report ?? ref.report,
        ref.snap,
        H,
        o.kind ?? 'full',
        o.sections ?? '{asr.1,asr.6.5}',
        ref.user,
        o.hint === undefined ? null : o.hint,
      ],
    );
  const section = (id: string, runId: string, sectionId = 'asr.1', state = 'generated') =>
    c.query(
      `INSERT INTO ai_draft_section (id, run_id, report_id, section_id, state, output,
         failure_reason, instructions_sha256, model_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'biovigil-fake-1')`,
      [
        id,
        runId,
        ref.report,
        sectionId,
        state,
        state === 'failed'
          ? null
          : '{"section":"asr.1","paragraphs":[],"nothingToReport":true,"gaps":[]}',
        state === 'failed' ? 'pii_detected' : null,
        H,
      ],
    );

  it('crée les deux tables, sans colonne de texte envoyé ni PII', async () => {
    const { rows } = await c.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_name IN ('ai_draft_run', 'ai_draft_section')`,
    );
    expect(new Set(rows.map((r) => r.table_name)).size).toBe(2);
    const cols = rows.map((r) => r.column_name);
    for (const banned of [
      /^text$/,
      /prompt$/,
      /instructions$/,
      /hint$/,
      /email/,
      /patient/,
      /initial/,
    ]) {
      expect(
        cols.filter((x) => banned.test(x)),
        String(banned),
      ).toEqual([]);
    }
  });

  it('refuse une section hors liste fermée et une régénération sans empreinte de consigne', async () => {
    expect(await pgError(run(nextId(), { sections: '{asr.4}' }))).toMatch(/ai_draft_run_check/);
    expect(await pgError(run(nextId(), { kind: 'regenerate', sections: '{asr.1}' }))).toMatch(
      /ai_draft_run_check/,
    );
    expect(
      await pgError(run(nextId(), { kind: 'regenerate', sections: '{asr.1,asr.2}', hint: H })),
    ).toMatch(/ai_draft_run_check/);
  });

  it('une seule exécution active par rapport', async () => {
    const a = nextId();
    await run(a, { report: ref.report2 });
    expect(await pgError(run(nextId(), { report: ref.report2 }))).toMatch(
      /ai_draft_run_one_active_per_report/,
    );
    await c.query(
      `UPDATE ai_draft_run SET state = 'failed', finished_at = now(),
                     failure_reason = 'disabled' WHERE id = $1`,
      [a],
    );
    await run(nextId(), { report: ref.report2 });
  });

  it('progression d’état contrôlée ; état terminal et colonnes figés ; aucune suppression', async () => {
    const id = nextId();
    await run(id);
    expect(
      await pgError(
        c.query(`UPDATE ai_draft_run SET state = 'completed', finished_at = now() WHERE id = $1`, [
          id,
        ]),
      ),
    ).toMatch(/transition queued -> completed/);
    await c.query(`UPDATE ai_draft_run SET state = 'running', started_at = now() WHERE id = $1`, [
      id,
    ]);
    expect(
      await pgError(c.query(`UPDATE ai_draft_run SET sections = '{asr.9}' WHERE id = $1`, [id])),
    ).toMatch(/transition running -> running|colonne figée/);
    // Fin sans date de fin : refusée par la contrainte.
    expect(
      await pgError(c.query(`UPDATE ai_draft_run SET state = 'completed' WHERE id = $1`, [id])),
    ).toMatch(/ai_draft_run_check/);
    await c.query(
      `UPDATE ai_draft_run SET state = 'completed', finished_at = now(), input_tokens = 10,
         output_tokens = 5, duration_ms = 12, model_id = 'biovigil-fake-1' WHERE id = $1`,
      [id],
    );
    expect(
      await pgError(c.query(`UPDATE ai_draft_run SET state = 'failed' WHERE id = $1`, [id])),
    ).toMatch(/état terminal figé/);
    expect(await pgError(c.query(`DELETE FROM ai_draft_run WHERE id = $1`, [id]))).toMatch(
      /ajout seulement/,
    );
    expect(await pgError(c.query(`TRUNCATE ai_draft_run CASCADE`))).toMatch(/BIOVIGIL_APPEND_ONLY/);
  });

  it('sections : ajout seulement, une par exécution et section, cohérence de l’état', async () => {
    const runId = nextId();
    await c.query(
      `UPDATE ai_draft_run SET state = 'failed', finished_at = now(), failure_reason = 'x'
                    WHERE report_id = $1 AND state IN ('queued', 'running')`,
      [ref.report2],
    );
    await run(runId, { report: ref.report2, kind: 'regenerate', sections: '{asr.1}', hint: H });
    const s = nextId();
    await section(s, runId);
    expect(await pgError(section(nextId(), runId))).toMatch(
      /ai_draft_section_run_id_section_id_key/,
    );
    expect(await pgError(section(nextId(), runId, 'asr.4'))).toMatch(/ai_draft_section_check/);
    await section(nextId(), runId, 'asr.6.5', 'failed');
    expect(
      await pgError(c.query(`UPDATE ai_draft_section SET state = 'failed' WHERE id = $1`, [s])),
    ).toMatch(/BIOVIGIL_APPEND_ONLY/);
    expect(await pgError(c.query(`DELETE FROM ai_draft_section WHERE id = $1`, [s]))).toMatch(
      /BIOVIGIL_APPEND_ONLY/,
    );
  });
});
