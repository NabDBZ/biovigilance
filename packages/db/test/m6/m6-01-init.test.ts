// M6-01 : schéma Prisma de M6 — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M6-010 (une transaction en vol par dossier), REQ-M6-013/017 (chemin ≤ 200, nom ≤ 64),
// REQ-M6-036/037 (paquet signé immuable, aucune suppression), INT-02 (idempotence de la demande).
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

const REF = {
  org: uuid7(0x6001),
  user: uuid7(0x6002),
  qa: uuid7(0x6003),
  submission: uuid7(0x6101),
  submission2: uuid7(0x6102),
  dossier: uuid7(0x6201),
} as const;
let counter = 0x6900;
const nextId = () => uuid7((counter += 1));
const SHA = 'a'.repeat(64);
const MD5 = 'b'.repeat(32);

const TABLES = [
  'm6_company_profile',
  'm6_regulatory_contact',
  'm6_dossier',
  'm6_dossier_id_request',
  'm6_submission_request',
  'm6_submission_package',
  'm6_package_file',
  'm6_validation_run',
  'm6_validation_finding',
  'm6_channel_config',
  'm6_certificate',
  'm6_transmission',
  'm6_acknowledgement',
  'm6_delivery_proof',
  'm6_channel_outage',
  'm6_external_enrollment',
  'm6_reconciliation',
];

describe.skipIf(!hasDatabase)('M6-01 Prisma : soumissions (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  async function insertSubmission(id: string): Promise<void> {
    await c.query(
      `INSERT INTO submissions (id, authority, channel, payload_document_version_ids, source_module, source_ref)
       VALUES ($1, 'HC_MHPD', 'CESG_USP', '{}', 'm2', to_jsonb($2::text))`,
      [id, `synth:${id}`],
    );
  }

  async function insertPackage(opts: { submissionId: string; version?: number }): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m6_submission_package (id, submission_id, package_version, dossier_id, format, top_level_folder, created_by_id)
       VALUES ($1, $2, $3, $4, 'non_ectd', 'p123456', $5)`,
      [id, opts.submissionId, opts.version ?? 1, REF.dossier, REF.user],
    );
    return id;
  }

  async function insertTransmission(packageId: string, status = 'queued'): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m6_transmission (id, submission_id, package_id, dossier_id, channel, environment, mode,
         idempotency_key, status, queued_at, initiated_by_id, updated_at)
       VALUES ($1, $2, $3, $4, 'cesg_as2', 'test', 'package', $5, $6::"M6TransmissionStatus", now(), $7, now())`,
      [id, REF.submission, packageId, REF.dossier, `key-${id}`, status, REF.user],
    );
    return id;
  }

  beforeAll(async () => {
    db = await createScratchDb('m6_init');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO organizations (id, legal_name, address, country_code, updated_at)
       VALUES ($1, 'SYNTH Biomed', '{}', 'CA', now())`,
      [REF.org],
    );
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
         ($1, 'https://login.example.test', 'synth-m6-ra', 'synth-ra@exemple.test', 'SYNTH RA', now()),
         ($2, 'https://login.example.test', 'synth-m6-qa', 'synth-qa@exemple.test', 'SYNTH QA', now())`,
      [REF.user, REF.qa],
    );
    await insertSubmission(REF.submission);
    await insertSubmission(REF.submission2);
    await c.query(
      `INSERT INTO m6_dossier (id, dossier_code, format, kind) VALUES ($1, 'p123456', 'non_ectd', 'human_drug')`,
      [REF.dossier],
    );
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('crée les 18 tables de M6 (17 du lot M6-01 et les observations de versions REP du lot M6-27)', async () => {
    const { rows } = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'm6\\_%'`,
    );
    expect(rows.map((r) => r.table_name).sort()).toEqual(
      [...TABLES, 'm6_rep_version_observation'].sort(),
    );
  });

  it('clés étrangères SQL vers le socle (submissions, users)', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m6_submission_package (id, submission_id, package_version, created_by_id)
         VALUES ($1, $2, 1, $3)`,
        [nextId(), nextId(), REF.user],
      ),
    );
    expect(msg).toContain('m6_submission_package_submission_id_xfk');
  });

  it('REQ-M6-017 : numéro de dossier contrôlé (I08)', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m6_dossier (id, dossier_code, format, kind) VALUES ($1, 'x12', 'non_ectd', 'other')`,
        [nextId()],
      ),
    );
    expect(msg).toContain('m6_dossier_code_chk');
    await c.query(
      `INSERT INTO m6_dossier (id, dossier_code, format, kind) VALUES ($1, 'f1234567', 'non_ectd', 'other')`,
      [nextId()],
    );
  });

  it('INT-02 : une seule demande par (sourceModule, sourceRef), en ajout seulement', async () => {
    const id = nextId();
    await c.query(
      `INSERT INTO m6_submission_request (id, submission_id, source_module, source_ref, request_sha256, requested_by_id)
       VALUES ($1, $2, 'm2', 'asr:SYNTH-1', $3, $4)`,
      [id, REF.submission, SHA, REF.user],
    );
    const dup = await pgError(
      c.query(
        `INSERT INTO m6_submission_request (id, submission_id, source_module, source_ref, request_sha256, requested_by_id)
         VALUES ($1, $2, 'm2', 'asr:SYNTH-1', $3, $4)`,
        [nextId(), REF.submission2, SHA, REF.user],
      ),
    );
    expect(dup).toContain('m6_submission_request_source_module_source_ref_key');
    expect(
      await pgError(
        c.query(`UPDATE m6_submission_request SET source_ref = 'x' WHERE id = $1`, [id]),
      ),
    ).toContain('BIOVIGIL_APPEND_ONLY');
    expect(
      await pgError(c.query(`DELETE FROM m6_submission_request WHERE id = $1`, [id])),
    ).toContain('BIOVIGIL_APPEND_ONLY');
    const e2b = await pgError(
      c.query(
        `INSERT INTO m6_submission_request (id, submission_id, source_module, source_ref, request_sha256, icsr_message_id, requested_by_id)
         VALUES ($1, $2, 'm2', 'asr:SYNTH-2', $3, $4, $5)`,
        [nextId(), REF.submission2, SHA, nextId(), REF.user],
      ),
    );
    expect(e2b).toContain('m6_submission_request_e2b_chk');
  });

  it('REQ-M6-013 / REQ-M6-017 : chemin ≤ 200 et nom ≤ 64 caractères', async () => {
    const pkg = await insertPackage({ submissionId: REF.submission, version: 10 });
    const longName = await pgError(
      c.query(
        `INSERT INTO m6_package_file (id, package_id, relative_path, file_name, bytes, sha256, md5, mime)
         VALUES ($1, $2, 'p123456/a.pdf', $3, 1, $4, $5, 'application/pdf')`,
        [nextId(), pkg, 'n'.repeat(65), SHA, MD5],
      ),
    );
    expect(longName).toMatch(/too long|trop long/i);
    const longPath = await pgError(
      c.query(
        `INSERT INTO m6_package_file (id, package_id, relative_path, file_name, bytes, sha256, md5, mime)
         VALUES ($1, $2, $3, 'a.pdf', 1, $4, $5, 'application/pdf')`,
        [nextId(), pkg, `p123456/${'d'.repeat(200)}`, SHA, MD5],
      ),
    );
    expect(longPath).toMatch(/too long|trop long/i);
  });

  it('REQ-M6-037 : paquet signé immuable (fichiers compris) ; seul `superseded` est permis', async () => {
    const pkg = await insertPackage({ submissionId: REF.submission, version: 2 });
    await c.query(
      `INSERT INTO m6_package_file (id, package_id, relative_path, file_name, bytes, sha256, md5, mime)
       VALUES ($1, $2, 'p123456/lettre.pdf', 'lettre.pdf', 10, $3, $4, 'application/pdf')`,
      [nextId(), pkg, SHA, MD5],
    );
    const noSeal = await pgError(
      c.query(
        `UPDATE m6_submission_package SET status = 'signed', locked_at = now() WHERE id = $1`,
        [pkg],
      ),
    );
    expect(noSeal).toContain('m6_submission_package_signed_chk');
    await c.query(
      `UPDATE m6_submission_package SET status = 'signed', locked_at = now(), manifest_sha256 = $2 WHERE id = $1`,
      [pkg, SHA],
    );
    expect(
      await pgError(
        c.query(`UPDATE m6_submission_package SET archive_sha256 = $2 WHERE id = $1`, [pkg, SHA]),
      ),
    ).toContain('M6_PACKAGE_LOCKED');
    expect(
      await pgError(
        c.query(
          `INSERT INTO m6_package_file (id, package_id, relative_path, file_name, bytes, sha256, md5, mime)
           VALUES ($1, $2, 'p123456/ajout.pdf', 'ajout.pdf', 1, $3, $4, 'application/pdf')`,
          [nextId(), pkg, SHA, MD5],
        ),
      ),
    ).toContain('M6_PACKAGE_LOCKED');
    expect(
      await pgError(c.query(`DELETE FROM m6_package_file WHERE package_id = $1`, [pkg])),
    ).toContain('M6_PACKAGE_LOCKED');
    await c.query(`UPDATE m6_submission_package SET status = 'superseded' WHERE id = $1`, [pkg]);
    expect(
      await pgError(c.query(`DELETE FROM m6_submission_package WHERE id = $1`, [pkg])),
    ).toContain('BIOVIGIL_APPEND_ONLY');
  });

  it('REQ-M6-010 : une seule transmission en vol par dossier ; les suivantes attendent en file', async () => {
    const p1 = await insertPackage({ submissionId: REF.submission, version: 3 });
    const p2 = await insertPackage({ submissionId: REF.submission, version: 4 });
    const t1 = await insertTransmission(p1, 'mdn_received');
    // La séquence suivante peut être mise en file…
    const t2 = await insertTransmission(p2);
    // … mais ne part pas tant que la première est en vol.
    const second = await pgError(
      c.query(`UPDATE m6_transmission SET status = 'sending' WHERE id = $1`, [t2]),
    );
    expect(second).toContain('m6_transmission_one_in_flight_per_dossier');
    await c.query(
      `UPDATE m6_transmission SET status = 'accepted', hc_official_receipt_at = now() WHERE id = $1`,
      [t1],
    );
    await c.query(`UPDATE m6_transmission SET status = 'sending' WHERE id = $1`, [t2]);
  });

  it('réception officielle obligatoire à hc_receipt_received ; accusé rapproché une seule fois', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m6_transmission (id, submission_id, channel, environment, mode, idempotency_key, status, queued_at, initiated_by_id)
         VALUES ($1, $2, 'cvp_as2', 'test', 'package', $3, 'hc_receipt_received', now(), $4)`,
        [nextId(), REF.submission2, `k-${nextId()}`, REF.user],
      ),
    );
    expect(msg).toContain('m6_transmission_receipt_chk');
    const ack = nextId();
    await c.query(
      `INSERT INTO m6_acknowledgement (id, type, received_at, raw_ref, raw_sha256, parsed, message_id)
       VALUES ($1, 'as2_mdn', now(), 'file:synth', $2, '{}', 'msg-1')`,
      [ack, SHA],
    );
    const tx = nextId();
    await c.query(
      `INSERT INTO m6_transmission (id, submission_id, channel, environment, mode, idempotency_key, queued_at, initiated_by_id)
       VALUES ($1, $2, 'cvp_as2', 'test', 'package', $3, now(), $4)`,
      [tx, REF.submission2, `k-${tx}`, REF.user],
    );
    await c.query(
      `UPDATE m6_acknowledgement SET transmission_id = $2, match_method = 'message_id' WHERE id = $1`,
      [ack, tx],
    );
    expect(
      await pgError(
        c.query(`UPDATE m6_acknowledgement SET message_id = 'autre' WHERE id = $1`, [ack]),
      ),
    ).toContain('BIOVIGIL_APPEND_ONLY');
  });

  it('§11.1 : un canal ne passe en mode direct qu’avec OQ/PQ et double approbation RA + QA', async () => {
    const id = nextId();
    await c.query(
      `INSERT INTO m6_channel_config (id, channel, authority, environment) VALUES ($1, 'cesg_as2', 'HC_MHPD', 'production')`,
      [id],
    );
    const { rows } = await c.query<{ mode: string; enabled: boolean }>(
      `SELECT mode, enabled FROM m6_channel_config WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ mode: 'package', enabled: false });
    expect(
      await pgError(
        c.query(
          `UPDATE m6_channel_config SET mode = 'direct', approved_by_id = $2, qa_approved_by_id = $2, validation_record_id = 'OQ-1' WHERE id = $1`,
          [id, REF.user],
        ),
      ),
    ).toContain('m6_channel_config_direct_chk');
  });
});
