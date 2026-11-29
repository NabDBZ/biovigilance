// M1-03 : entités cliniques en PostgreSQL — test canari PII (aucune valeur en clair dans les
// colonnes stockées), C.2.r.5 unique, immuabilité des lignes d'une version verrouillée.
// REQ-M1-031, REQ-M1-032, REQ-M1-037. Données synthétiques (canaris « SYNTHCANARY »).
import { asUuid, type UUID } from '@biovigil/contracts';
import { createInMemoryCore } from '@biovigil/testing';
import { M1_MANIFEST } from '@biovigil/contracts/m1';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SYNTH_REF,
  createMigratedDb,
  hasDatabase,
  pgError,
  seedReferences,
  synthUuid,
  type ScratchDb,
} from '../test-support/scratch-db.js';
import { IcsrPiiCodec } from './index.js';

const CANARY = 'SYNTHCANARY';
let n = 0x8000;
const id = () => asUuid(synthUuid(++n));

describe.skipIf(!hasDatabase)('M1-03 entités cliniques et PII (PostgreSQL)', () => {
  let db: ScratchDb;
  const codec = new IcsrPiiCodec(createInMemoryCore({ manifests: [M1_MANIFEST] }).pii);

  async function newCase(): Promise<{ caseId: UUID; versionId: UUID }> {
    const caseId = id();
    const versionId = id();
    const { rows } = await db.client.query<{ n: string }>(
      `SELECT biovigil_number('ICSR', 2027) AS n`,
    );
    const num = rows[0]!.n;
    await db.client.query(
      `INSERT INTO icsr_case (id, case_number, safety_report_id, worldwide_uid, report_type, source_nature,
         initial_receipt_at, day0_at, is_domestic, updated_at)
       VALUES ($1, $2, $3, $3, 'spontaneous', 'unsolicited', now(), now(), true, now())`,
      [caseId, num, `CA-BIOMED-${num.slice(9, 13)}${num.slice(14)}`],
    );
    await db.client.query(
      `INSERT INTO icsr_case_version (id, case_id, version_no, kind, latest_info_at, day0_at, change_summary,
         meddra_version, created_by_id)
       VALUES ($1, $2, 1, 'initial', now(), now(), 'SYNTH', '29.1', $3)`,
      [versionId, caseId, SYNTH_REF.user],
    );
    return { caseId, versionId };
  }

  async function insertReporter(versionId: UUID, caseId: UUID, seq: number, primary: boolean) {
    const r = await codec.encryptReporter(caseId, {
      givenName: `${CANARY} Prénom`,
      familyName: `${CANARY} Nom`,
      phone: `${CANARY} 555-0100`,
      email: `${CANARY.toLowerCase()}@exemple.test`,
    });
    await db.client.query(
      `INSERT INTO icsr_reporter (id, case_version_id, seq, given_name, family_name, phone, email, name_hmac,
         qualification, is_primary_for_regulatory, country)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'physician', $9, 'CA')`,
      [id(), versionId, seq, r.givenName, r.familyName, r.phone, r.email, r.nameHmac, primary],
    );
  }

  beforeAll(async () => {
    db = await createMigratedDb('clinical');
    await seedReferences(db.client);
  });
  afterAll(async () => {
    await db?.close();
  });

  it('crée les 16 tables cliniques', async () => {
    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM information_schema.tables WHERE table_schema = current_schema()
         AND table_name IN ('icsr_reporter','icsr_patient','icsr_medical_history','icsr_past_drug',
           'icsr_death_cause','icsr_product','icsr_dosage','icsr_indication','icsr_reaction','icsr_test',
           'icsr_causality','icsr_narrative','icsr_literature_ref','icsr_study','icsr_attachment_link',
           'icsr_case_flag')`,
    );
    expect(rows[0]!.n).toBe('16');
  });

  it('test canari PII : aucune valeur en clair dans les colonnes stockées', async () => {
    const { caseId, versionId } = await newCase();
    await insertReporter(versionId, caseId, 1, true);
    const p = await codec.encryptPatient(caseId, {
      initials: `${CANARY}JD`,
      birthDate: '1980-05-03',
      recordNumbers: [{ kind: 'hospital', value: `${CANARY}-MRN` }],
      parent: `${CANARY} parent`,
    });
    await db.client.query(
      `INSERT INTO icsr_patient (id, case_version_id, initials, initials_hmac, record_numbers, has_record_number,
         birth_date, birth_date_hmac, parent, sex)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'female')`,
      [
        id(),
        versionId,
        p.initials,
        p.initialsHmac,
        p.recordNumbers,
        p.hasRecordNumber,
        p.birthDate,
        p.birthDateHmac,
        p.parent,
      ],
    );
    const { rows } = await db.client.query<{
      table_name: string;
      column_name: string;
      data_type: string;
    }>(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name LIKE 'icsr\\_%'
          AND data_type IN ('bytea', 'text', 'jsonb', 'character')`,
    );
    let scanned = 0;
    for (const c of rows) {
      const expr =
        c.data_type === 'bytea'
          ? `encode("${c.column_name}", 'escape')`
          : `"${c.column_name}"::text`;
      const hit = await db.client.query(
        `SELECT 1 FROM "${c.table_name}" WHERE ${expr} ILIKE '%' || $1 || '%' LIMIT 1`,
        [CANARY],
      );
      expect(hit.rowCount, `${c.table_name}.${c.column_name}`).toBe(0);
      scanned += 1;
    }
    expect(scanned).toBeGreaterThan(40);
  });

  it('@REQ-M1-037 refuse une deuxième source principale (C.2.r.5) dans la même version', async () => {
    const { caseId, versionId } = await newCase();
    await insertReporter(versionId, caseId, 1, true);
    await insertReporter(versionId, caseId, 2, false);
    expect(await pgError(insertReporter(versionId, caseId, 3, true))).toMatch(
      /BIOVIGIL_M1_PRIMARY_REPORTER/,
    );
  });

  it('@REQ-M1-031 @REQ-M1-032 refuse INSERT, UPDATE et DELETE sous une version verrouillée (y compris petits-enfants)', async () => {
    const { versionId } = await newCase();
    const productId = id();
    await db.client.query(
      `INSERT INTO icsr_product (id, case_version_id, seq, role, is_biomed_product, product_id, name_as_reported)
       VALUES ($1, $2, 1, 'suspect', true, $3, 'SYNTH Bio-Oxycodone')`,
      [productId, versionId, SYNTH_REF.product],
    );
    const reactionId = id();
    await db.client.query(
      `INSERT INTO icsr_reaction (id, case_version_id, seq, verbatim, verbatim_language, meddra_version, llt_code,
         pt_code, primary_soc_code, serious_hospital, seriousness_source)
       VALUES ($1, $2, 1, 'SYNTH somnolence', 'fre', '29.1', 10041349, 10041349, 10029205, true, 'reporter')`,
      [reactionId, versionId],
    );
    await db.client.query(
      `INSERT INTO icsr_dosage (id, product_id, batch_lot) VALUES ($1, $2, 'SYNTH-LOT-1')`,
      [id(), productId],
    );
    await db.client.query(
      `UPDATE icsr_case_version SET status = 'locked', locked_at = now(), snapshot = '{}', snapshot_sha256 = $2
        WHERE id = $1`,
      [versionId, 'b'.repeat(64)],
    );
    expect(
      await pgError(
        db.client.query(`UPDATE icsr_reaction SET serious_hospital = false WHERE id = $1`, [
          reactionId,
        ]),
      ),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    expect(
      await pgError(db.client.query(`DELETE FROM icsr_reaction WHERE id = $1`, [reactionId])),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    expect(
      await pgError(
        db.client.query(`UPDATE icsr_dosage SET batch_lot = 'SYNTH-LOT-2' WHERE product_id = $1`, [
          productId,
        ]),
      ),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    expect(
      await pgError(
        db.client.query(
          `INSERT INTO icsr_case_flag (id, case_version_id, situation) VALUES ($1, $2, 'overdose')`,
          [id(), versionId],
        ),
      ),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
  });

  it('contrôle les codes et sources (E.i.3.2, G.k.10.r, causalité)', async () => {
    const { versionId } = await newCase();
    expect(
      await pgError(
        db.client.query(
          `INSERT INTO icsr_product (id, case_version_id, seq, role, is_biomed_product, name_as_reported, additional_info_codes)
           VALUES ($1, $2, 1, 'suspect', true, 'SYNTH', '{2,12}')`,
          [id(), versionId],
        ),
      ),
    ).toMatch(/icsr_product_additional_info_chk/);
    expect(
      await pgError(
        db.client.query(
          `INSERT INTO icsr_reaction (id, case_version_id, seq, verbatim, verbatim_language, meddra_version, llt_code,
             pt_code, primary_soc_code, seriousness_source)
           VALUES ($1, $2, 1, 'SYNTH', 'fre', '29.1', 10041349, 10041349, 10029205, 'medecin')`,
          [id(), versionId],
        ),
      ),
    ).toMatch(/icsr_reaction_seriousness_source_chk/);
  });
});
