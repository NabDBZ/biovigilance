// M1-02 : réception, cas, versions de cas — migration rejouée depuis 0001_core sur une base
// jetable, numérotation, contrôles et immuabilité d'une version verrouillée.
// REQ-M1-005 (jour 0), REQ-M1-015 (amendement sans jour 0), REQ-M1-031 et REQ-M1-032
// (immuabilité, aucune suppression physique), REQ-M1-037 (format de C.1.1).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasDatabase, pgError } from '../helpers.js';
import { REF, insertCase, lockVersion, nextId, setupM1Db, type M1Db } from './fixtures.js';

describe.skipIf(!hasDatabase)('M1-02 Prisma : intake, cas, version (PostgreSQL)', () => {
  let m: M1Db;

  beforeAll(async () => {
    m = await setupM1Db('core');
  });
  afterAll(async () => {
    await m?.close();
  });

  it('crée les tables icsr_intake, icsr_case et icsr_case_version', async () => {
    const { rows } = await m.client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name IN ('icsr_intake','icsr_case','icsr_case_version')
        ORDER BY 1`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      'icsr_case',
      'icsr_case_version',
      'icsr_intake',
    ]);
  });

  it('numérote les cas BIO-ICSR-AAAA-NNNNNN et les intakes BIO-INT-AAAA-NNNNNN (biovigil_number)', async () => {
    const a = await insertCase(m.client);
    const b = await insertCase(m.client);
    expect(a.caseNumber).toMatch(/^BIO-ICSR-2027-\d{6}$/);
    expect(Number(b.caseNumber.slice(-6))).toBe(Number(a.caseNumber.slice(-6)) + 1);
    const { rows } = await m.client.query<{ n: string }>(
      `SELECT biovigil_number('INT', 2027) AS n`,
    );
    expect(rows[0]!.n).toBe('BIO-INT-2027-000001');
  });

  it('@REQ-M1-037 refuse un C.1.1 hors format CA-BIOMED-NNNNNNNNNN', async () => {
    const msg = await pgError(
      m.client.query(
        `INSERT INTO icsr_case (id, case_number, safety_report_id, worldwide_uid, report_type, source_nature,
           initial_receipt_at, day0_at, is_domestic, updated_at)
         VALUES ($1, 'BIO-ICSR-2027-999999', 'CA-BIO-MED-1', 'x', 'spontaneous', 'unsolicited', now(), now(), true, now())`,
        [nextId()],
      ),
    );
    expect(msg).toMatch(/icsr_case_safety_report_id_format_chk/);
  });

  it('@REQ-M1-015 impose day0_at NULL si et seulement si kind = amendment', async () => {
    expect(await pgError(insertCase(m.client, { kind: 'amendment' }))).toMatch(
      /icsr_case_version_day0_amendment_chk/,
    );
    expect(await pgError(insertCase(m.client, { kind: 'followup', day0: null }))).toMatch(
      /icsr_case_version_day0_amendment_chk/,
    );
  });

  it('@REQ-M1-005 refuse un intake « valid » sans jour 0', async () => {
    const msg = await pgError(
      m.client.query(
        `INSERT INTO icsr_intake (id, intake_number, channel, status, received_at, awareness_party_org_id)
         VALUES ($1, 'BIO-INT-2027-000777', 'email', 'valid', now(), $2)`,
        [nextId(), REF.biomedOrg],
      ),
    );
    expect(msg).toMatch(/icsr_intake_valid_has_day0_chk/);
  });

  it('applique les clés étrangères vers core (organisation inconnue refusée)', async () => {
    const msg = await pgError(
      m.client.query(
        `INSERT INTO icsr_intake (id, intake_number, channel, received_at, awareness_party_org_id)
         VALUES ($1, 'BIO-INT-2027-000778', 'email', now(), $2)`,
        [nextId(), nextId()],
      ),
    );
    expect(msg).toMatch(/icsr_intake_awareness_party_org_id_xfk/);
  });

  it('@REQ-M1-031 @REQ-M1-032 permet le verrouillage puis refuse toute modification de la version', async () => {
    const { versionId } = await insertCase(m.client);
    await m.client.query(
      `UPDATE icsr_case_version SET change_summary = 'SYNTH brouillon' WHERE id = $1`,
      [versionId],
    );
    await lockVersion(m.client, versionId);
    expect(
      await pgError(
        m.client.query(`UPDATE icsr_case_version SET change_summary = 'x' WHERE id = $1`, [
          versionId,
        ]),
      ),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    expect(
      await pgError(
        m.client.query(`UPDATE icsr_case_version SET locked_at = NULL WHERE id = $1`, [versionId]),
      ),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
  });

  it('refuse un verrouillage sans instantané haché', async () => {
    const { versionId } = await insertCase(m.client);
    expect(
      await pgError(
        m.client.query(
          `UPDATE icsr_case_version SET status = 'locked', locked_at = now() WHERE id = $1`,
          [versionId],
        ),
      ),
    ).toMatch(/icsr_case_version_locked_chk/);
  });

  it('refuse toute suppression physique (versions, cas, intakes)', async () => {
    const { caseId, versionId } = await insertCase(m.client);
    expect(
      await pgError(m.client.query(`DELETE FROM icsr_case_version WHERE id = $1`, [versionId])),
    ).toMatch(/BIOVIGIL_M1_IMMUTABLE/);
    expect(await pgError(m.client.query(`DELETE FROM icsr_case WHERE id = $1`, [caseId]))).toMatch(
      /BIOVIGIL_APPEND_ONLY/,
    );
    expect(await pgError(m.client.query(`TRUNCATE icsr_intake CASCADE`))).toMatch(
      /BIOVIGIL_APPEND_ONLY/,
    );
  });

  it('retire DELETE et TRUNCATE au rôle biovigil_app sur les tables racines', async () => {
    const { rows } = await m.client.query<{ t: string; del: boolean; upd: boolean }>(
      `SELECT t, has_table_privilege('biovigil_app', t, 'DELETE') AS del,
              has_table_privilege('biovigil_app', t, 'UPDATE') AS upd
         FROM unnest(ARRAY['icsr_intake','icsr_case','icsr_case_version']) AS t`,
    );
    for (const r of rows) {
      expect(r.del, r.t).toBe(false);
      expect(r.upd, r.t).toBe(true);
    }
  });
});
