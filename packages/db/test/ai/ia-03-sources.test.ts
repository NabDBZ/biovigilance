// IA-01 lot L3 : sources et passages de la rédaction assistée — migration rejouée depuis 0001_core
// sur une base jetable. Liste blanche des types, référence d'origine obligatoire, idempotence par
// (type, sha256), décalages cohérents, ajout seulement (aucune suppression physique) et aucune
// colonne PII. Données 100 % synthétiques.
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

const HASH = 'b'.repeat(64);
let counter = 0xa1300;
const nextId = () => uuid7((counter += 1));

export const AI_TABLES = ['ai_source_document', 'ai_source_page', 'ai_source_passage'];

describe.skipIf(!hasDatabase)('IA-01 L3 Prisma : sources et passages (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;
  let user: string;

  beforeAll(async () => {
    db = await createScratchDb('ia_03');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    user = nextId();
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-ia', 'synth-ia@exemple.test', 'SYNTH IA', now())`,
      [user],
    );
  }, 180_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  const doc = (id: string, type: string, sha: string, extra: Record<string, string> = {}) =>
    c.query(
      `INSERT INTO ai_source_document (id, type, pmid, m5_notice_ref, title, language, licence,
         sha256, page_count, extractor, retrieved_at, created_by)
       VALUES ($1, $2, $3, $4, 'Synthetic source', 'en', 'synthetic', $5, 1, 'text-v1', now(), $6)`,
      [id, type, extra.pmid ?? null, extra.notice ?? null, sha, user],
    );

  it('crée les trois tables, sans colonne PII', async () => {
    const { rows } = await c.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_name = ANY($1::text[])`,
      [AI_TABLES],
    );
    expect(new Set(rows.map((r) => r.table_name))).toEqual(new Set(AI_TABLES));
    const cols = rows.map((r) => r.column_name);
    for (const banned of [
      /contact/,
      /email/,
      /initial/,
      /patient/,
      /author/,
      /birth/,
      /^age$/,
      /^sex$/,
    ]) {
      expect(
        cols.filter((col) => banned.test(col)),
        String(banned),
      ).toEqual([]);
    }
  });

  it('refuse un type hors liste blanche (ex. Embase)', async () => {
    const msg = await pgError(doc(nextId(), 'embase_abstract', HASH, { pmid: '1' }));
    expect(msg).toMatch(/ai_source_document_type_check/);
  });

  it('exige la référence d’origine propre au type', async () => {
    expect(await pgError(doc(nextId(), 'pubmed_abstract', HASH))).toMatch(/origin_check/);
    expect(await pgError(doc(nextId(), 'hc_public_notice', HASH))).toMatch(/origin_check/);
  });

  it('idempotence : un seul document par (type, sha256)', async () => {
    await doc(nextId(), 'pubmed_abstract', HASH, { pmid: '90000001' });
    const msg = await pgError(doc(nextId(), 'pubmed_abstract', HASH, { pmid: '90000001' }));
    expect(msg).toMatch(/ai_source_document_type_sha256_key/);
    // Même contenu, autre type : permis.
    await doc(nextId(), 'hc_public_notice', HASH, { notice: 'recall:SYN-1' });
  });

  it('décalages cohérents et ajout seulement (aucune modification ni suppression)', async () => {
    const d = nextId();
    await doc(d, 'pubmed_abstract', 'c'.repeat(64), { pmid: '90000002' });
    await c.query(
      `INSERT INTO ai_source_page (id, document_id, page_number, text, sha256)
       VALUES ($1, $2, 1, 'Background text.', $3)`,
      [nextId(), d, HASH],
    );
    const passage = (start: number, end: number) =>
      c.query(
        `INSERT INTO ai_source_passage (id, document_id, ordinal, section_path, page_start, page_end,
           char_start, char_end, text, sha256)
         VALUES ($1, $2, $3, '{Abstract,Background}', 1, 1, $4, $5, 'Background text.', $6)`,
        [nextId(), d, start, start, end, HASH],
      );
    expect(await pgError(passage(10, 2))).toMatch(/ai_source_passage_check/);
    await passage(0, 16);
    expect(await pgError(c.query(`UPDATE ai_source_passage SET text = 'x'`))).toMatch(
      /BIOVIGIL_APPEND_ONLY/,
    );
    expect(await pgError(c.query(`DELETE FROM ai_source_page`))).toMatch(/BIOVIGIL_APPEND_ONLY/);
    expect(await pgError(c.query(`DELETE FROM ai_source_document WHERE id = $1`, [d]))).toMatch(
      /BIOVIGIL_APPEND_ONLY/,
    );
    expect(await pgError(c.query(`TRUNCATE ai_source_passage`))).toMatch(/BIOVIGIL_APPEND_ONLY/);
  });
});
