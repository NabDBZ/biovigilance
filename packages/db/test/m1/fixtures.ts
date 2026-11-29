/**
 * Outils des tests PostgreSQL de M1 (propriété M1) : base jetable migrée depuis `0001_core`,
 * lignes de référence synthétiques minimales (organisation, utilisateur, partenaire, produit) et
 * insertion d'un cas et de sa version. Données 100 % synthétiques (préfixe SYNTH).
 */
import type pg from 'pg';
import { connect, createScratchDb, migrateDeploy, uuid7, type ScratchDb } from '../helpers.js';

/** Identifiants synthétiques fixes des lignes de référence. */
export const REF = {
  biomedOrg: uuid7(0x1001),
  licensorOrg: uuid7(0x1002),
  user: uuid7(0x2001),
  licensorPartner: uuid7(0x3001),
  substance: uuid7(0x4001),
  product: uuid7(0x5001),
  presentation: uuid7(0x5002),
} as const;

let counter = 0x9000;
/** UUID v7 synthétique unique dans le fichier de test. */
export function nextId(): string {
  counter += 1;
  return uuid7(counter);
}

export interface M1Db {
  db: ScratchDb;
  client: pg.Client;
  close: () => Promise<void>;
}

/** Crée une base jetable, rejoue toutes les migrations et insère les lignes de référence. */
export async function setupM1Db(label: string): Promise<M1Db> {
  const db = await createScratchDb(`m1_${label}`);
  await migrateDeploy(db.url);
  const client = await connect(db.url);
  await client.query(
    `INSERT INTO organizations (id, legal_name, address, country_code, updated_at) VALUES
       ($1, 'SYNTH Biomed', '{}', 'CA', now()), ($2, 'SYNTH Concédant', '{}', 'IN', now())`,
    [REF.biomedOrg, REF.licensorOrg],
  );
  await client.query(
    `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
     VALUES ($1, 'https://login.example.test', 'synth-1', 'synth1@exemple.test', 'SYNTH Spécialiste', now())`,
    [REF.user],
  );
  await client.query(
    `INSERT INTO partners (id, organization_id, partner_type, updated_at)
     VALUES ($1, $2, 'licensor', now())`,
    [REF.licensorPartner, REF.licensorOrg],
  );
  return {
    db,
    client,
    close: async () => {
      await client.end();
      await db.drop();
    },
  };
}

/** Insère un cas (numéro par biovigil_number) et sa version 1 ; retourne les identifiants. */
export async function insertCase(
  c: pg.Client,
  opts: { kind?: string; day0?: string | null } = {},
): Promise<{ caseId: string; versionId: string; caseNumber: string }> {
  const caseId = nextId();
  const versionId = nextId();
  const { rows } = await c.query<{ n: string }>(`SELECT biovigil_number('ICSR', 2027) AS n`);
  const caseNumber = rows[0]!.n;
  const digits = caseNumber.replace(/^BIO-ICSR-(\d{4})-(\d{6})$/, '$1$2');
  await c.query(
    `INSERT INTO icsr_case (id, case_number, safety_report_id, worldwide_uid, report_type, source_nature,
       initial_receipt_at, day0_at, is_domestic, updated_at)
     VALUES ($1, $2, $3, $3, 'spontaneous', 'unsolicited', '2027-03-02T20:00:00Z', '2027-03-02T20:00:00Z', true, now())`,
    [caseId, caseNumber, `CA-BIOMED-${digits}`],
  );
  const day0 = opts.day0 === undefined ? '2027-03-02T20:00:00Z' : opts.day0;
  await c.query(
    `INSERT INTO icsr_case_version (id, case_id, version_no, kind, latest_info_at, day0_at,
       change_summary, meddra_version, created_by_id)
     VALUES ($1, $2, 1, $3, '2027-03-02T20:00:00Z', $4, 'SYNTH initial', '29.1', $5)`,
    [versionId, caseId, opts.kind ?? 'initial', day0, REF.user],
  );
  await c.query(`UPDATE icsr_case SET current_version_id = $1 WHERE id = $2`, [versionId, caseId]);
  return { caseId, versionId, caseNumber };
}

/** Verrouille une version (instantané synthétique). */
export async function lockVersion(c: pg.Client, versionId: string): Promise<void> {
  await c.query(
    `UPDATE icsr_case_version SET status = 'locked', locked_at = now(),
       snapshot = '{"synthetic":true}', snapshot_sha256 = $2 WHERE id = $1`,
    [versionId, 'a'.repeat(64)],
  );
}
