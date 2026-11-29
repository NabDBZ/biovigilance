// M1-04 : messages, ACK, partenaires, RSI, déclarabilité, MedDRA — migration rejouée depuis
// 0001_core sur une base jetable. REQ-M1-004 (RSI), REQ-M1-017 (ententes), REQ-M1-020 (MedDRA
// active unique), REQ-M1-033 (décision tracée), REQ-M1-039 (ACK conservés).
// Certaines lignes exigent une signature ou une monographie de M0 : le test retire, dans une
// transaction annulée, les seules contraintes de référence vers core pour isoler la règle testée.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDatabase, pgError } from '../helpers.js';
import { REF, insertCase, lockVersion, nextId, setupM1Db, type M1Db } from './fixtures.js';

const TABLES = [
  'icsr_reference_safety_info',
  'icsr_rsi_term',
  'icsr_expectedness',
  'icsr_other_identifier',
  'icsr_linked_report',
  'icsr_duplicate_candidate',
  'icsr_reportability_decision',
  'icsr_follow_up_request',
  'icsr_e2b_message',
  'icsr_e2b_ack',
  'icsr_sdea_terms',
  'icsr_partner_exchange',
  'icsr_partner_reconciliation',
  'meddra_version',
  'meddra_llt',
  'meddra_pt',
  'meddra_hierarchy',
  'meddra_term_name',
  'meddra_smq_content',
];

describe.skipIf(!hasDatabase)('M1-04 Prisma : échanges, RSI et MedDRA (PostgreSQL)', () => {
  let m: M1Db;
  let inTx = false;

  /** Exécute `fn` dans une transaction toujours annulée. */
  async function inRollback(fn: () => Promise<void>): Promise<void> {
    await m.client.query('BEGIN');
    inTx = true;
    try {
      await fn();
    } finally {
      inTx = false;
      await m.client.query('ROLLBACK');
    }
  }

  /** Erreur attendue dans une transaction ouverte : point de sauvegarde puis retour arrière. */
  async function failSp(run: () => Promise<unknown>): Promise<string> {
    if (!inTx) return pgError(run());
    await m.client.query('SAVEPOINT expect_fail');
    const msg = await pgError(run());
    await m.client.query('ROLLBACK TO SAVEPOINT expect_fail');
    return msg;
  }

  beforeAll(async () => {
    m = await setupM1Db('exchanges');
  });
  afterAll(async () => {
    await m?.close();
  });

  it('crée les 19 tables du lot', async () => {
    const { rows } = await m.client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = ANY($1)`,
      [TABLES],
    );
    expect(rows.map((r) => r.table_name).sort()).toEqual([...TABLES].sort());
  });

  it('@REQ-M1-020 refuse deux versions MedDRA actives', async () => {
    await inRollback(async () => {
      await m.client.query(`ALTER TABLE meddra_version DROP CONSTRAINT meddra_version_format_chk`);
      await m.client.query(
        `INSERT INTO meddra_version (version, languages, released_at, loaded_at, files_sha256, active)
         VALUES ('29.1', '{en,fr}', '2026-09-01', now(), '{}', true), ('30.0', '{en}', '2027-03-01', now(), '{}', false)`,
      );
      expect(
        await failSp(() =>
          m.client.query(`UPDATE meddra_version SET active = true WHERE version = '30.0'`),
        ),
      ).toMatch(/BIOVIGIL_M1_MEDDRA_ACTIVE/);
    });
  });

  it('@REQ-M1-020 exige une signature pour activer une version MedDRA', async () => {
    expect(
      await failSp(() =>
        m.client.query(
          `INSERT INTO meddra_version (version, languages, released_at, loaded_at, files_sha256, active)
           VALUES ('29.1', '{en}', '2026-09-01', now(), '{}', true)`,
        ),
      ),
    ).toMatch(/meddra_version_format_chk/);
  });

  it('@REQ-M1-004 fige les termes d’une RSI activée et exige un motif si la décision diffère de la proposition', async () => {
    await inRollback(async () => {
      for (const c of [
        'icsr_reference_safety_info_document_version_id_xfk',
        'icsr_reference_safety_info_product_id_xfk',
        'icsr_reference_safety_info_approved_signature_id_xfk',
      ]) {
        await m.client.query(`ALTER TABLE icsr_reference_safety_info DROP CONSTRAINT ${c}`);
      }
      const rsi = nextId();
      await m.client.query(
        `INSERT INTO icsr_reference_safety_info (id, product_id, document_version_id, effective_from, meddra_version)
         VALUES ($1, $2, $3, '2026-01-01T05:00:00Z', '29.1')`,
        [rsi, nextId(), nextId()],
      );
      await m.client.query(
        `INSERT INTO icsr_rsi_term (id, rsi_id, pt_code) VALUES ($1, $2, 10041349)`,
        [nextId(), rsi],
      );
      expect(
        await failSp(() =>
          m.client.query(`UPDATE icsr_reference_safety_info SET status = 'active' WHERE id = $1`, [
            rsi,
          ]),
        ),
      ).toMatch(/icsr_rsi_active_signed_chk/);
      await m.client.query(
        `UPDATE icsr_reference_safety_info SET status = 'active', approved_signature_id = $2, activated_at = now()
          WHERE id = $1`,
        [rsi, nextId()],
      );
      expect(
        await failSp(() =>
          m.client.query(
            `INSERT INTO icsr_rsi_term (id, rsi_id, pt_code) VALUES ($1, $2, 10019211)`,
            [nextId(), rsi],
          ),
        ),
      ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);

      const { versionId } = await insertCase(m.client);
      const product = nextId();
      const reaction = nextId();
      await m.client.query(
        `INSERT INTO icsr_product (id, case_version_id, seq, role, is_biomed_product, name_as_reported)
         VALUES ($1, $2, 1, 'suspect', true, 'SYNTH Bio-Oxycodone')`,
        [product, versionId],
      );
      await m.client.query(
        `INSERT INTO icsr_reaction (id, case_version_id, seq, verbatim, verbatim_language, meddra_version, llt_code,
           pt_code, primary_soc_code, seriousness_source)
         VALUES ($1, $2, 1, 'SYNTH', 'fre', '29.1', 10041349, 10041349, 10029205, 'reporter')`,
        [reaction, versionId],
      );
      const insertExpectedness = (expected: boolean, rationale: string | null) =>
        m.client.query(
          `INSERT INTO icsr_expectedness (id, case_version_id, product_id, reaction_id, rsi_id, system_proposal,
             expected, rationale, assessed_by_id, assessed_at)
           VALUES ($1, $2, $3, $4, $5, true, $6, $7, $8, now())`,
          [nextId(), versionId, product, reaction, rsi, expected, rationale, REF.user],
        );
      expect(await failSp(() => insertExpectedness(false, null))).toMatch(
        /icsr_expectedness_rationale_chk/,
      );
      await insertExpectedness(false, 'SYNTH gravité non mentionnée dans la monographie');
      await lockVersion(m.client, versionId);
      expect(
        await failSp(() =>
          m.client.query(
            `UPDATE icsr_expectedness SET expected = true WHERE case_version_id = $1`,
            [versionId],
          ),
        ),
      ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    });
  });

  it('@REQ-M1-033 exige un code de règle M1 pour une décision « déclarable »', async () => {
    const { versionId } = await insertCase(m.client);
    const insert = (required: boolean, rule: string | null) =>
      m.client.query(
        `INSERT INTO icsr_reportability_decision (id, case_version_id, destination, required, rule_code,
           rule_set_version, rationale, decided_by_id, decided_at)
         VALUES ($1, $2, 'HC_CV', $3, $4, 'm1-rules@1', 'SYNTH', $5, now())`,
        [nextId(), versionId, required, rule, REF.user],
      );
    expect(await failSp(() => insert(true, null))).toMatch(/icsr_reportability_decision_rule_chk/);
    expect(await failSp(() => insert(true, 'M4_X'))).toMatch(
      /icsr_reportability_decision_rule_chk/,
    );
    await insert(true, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D');
    await insert(false, null);
  });

  it('@REQ-M1-039 interdit un message approuvé sans signature et toute suppression de message', async () => {
    const { versionId } = await insertCase(m.client);
    const msg = nextId();
    await m.client.query(
      `INSERT INTO icsr_e2b_message (id, case_version_id, destination, format, profile, batch_number, message_number,
         sender_id, receiver_id, report_kind, generated_by_id)
       VALUES ($1, $2, 'HC_CV', 'R2', 'hc-cv-r2@draft', 'SYNTH-B-1', 'SYNTH-M-1', 'BIOMED', 'HC', 'initial', $3)`,
      [msg, versionId, REF.user],
    );
    expect(
      await failSp(() =>
        m.client.query(
          `UPDATE icsr_e2b_message SET status = 'approved_for_submission' WHERE id = $1`,
          [msg],
        ),
      ),
    ).toMatch(/icsr_e2b_message_signed_chk/);
    expect(
      await failSp(() => m.client.query(`DELETE FROM icsr_e2b_message WHERE id = $1`, [msg])),
    ).toMatch(/BIOVIGIL_APPEND_ONLY/);
  });

  it('@REQ-M1-017 contrôle les conditions d’entente (DAMM = Biomed, formats, délais)', async () => {
    await inRollback(async () => {
      await m.client.query(
        `ALTER TABLE icsr_sdea_terms DROP CONSTRAINT icsr_sdea_terms_agreement_document_id_xfk`,
      );
      const insert = (submitter: string, days: number) =>
        m.client.query(
          `INSERT INTO icsr_sdea_terms (id, partner_id, agreement_document_id, effective_from, product_ids,
             inbound_serious_days, inbound_non_serious_days, outbound_serious_days, outbound_non_serious_days,
             exchange_format, literature_owner, foreign_cases_scope, reconciliation_frequency, hc_submitter)
           VALUES ($1, $2, $3, now(), '{}', 2, 30, $4, 30, 'e2b_r3', 'biomed', 'SYNTH', 'monthly', $5)`,
          [nextId(), REF.licensorPartner, nextId(), days, submitter],
        );
      expect(await failSp(() => insert('partner', 2))).toMatch(/icsr_sdea_terms_chk/);
      expect(await failSp(() => insert('biomed', -1))).toMatch(/icsr_sdea_terms_chk/);
      await insert('biomed', 2);
    });
  });

  it('retire DELETE au rôle applicatif sur les enregistrements d’échange', async () => {
    const { rows } = await m.client.query<{ ok: boolean }>(
      `SELECT bool_or(has_table_privilege('biovigil_app', t, 'DELETE')) AS ok
         FROM unnest(ARRAY['icsr_e2b_message','icsr_e2b_ack','icsr_partner_exchange','icsr_sdea_terms']) AS t`,
    );
    expect(rows[0]!.ok).toBe(false);
  });
});
