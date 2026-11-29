// M3-01 : schéma Prisma de M3 — migration rejouée depuis 0001_core sur une base jetable.
// REQ-M3-001 (fréquence ≤ 14 j sauf justification), REQ-M3-008 (exécution terminée = SearchRecord),
// REQ-M3-009 (critère manquant), REQ-M3-016 (aucune suppression physique), REQ-M3-023 (voie
// d'obtention). Données 100 % synthétiques.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { M3_SEED_SOURCES, seedM3Sources } from '../../seed/m3/index.js';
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
  author: uuid7(0x3001),
  head: uuid7(0x3002),
  substance: uuid7(0x3101),
  pubmed: M3_SEED_SOURCES[0]!.id,
} as const;
let counter = 0x3900;
const nextId = () => uuid7((counter += 1));
const HASH = 'c'.repeat(64);

const TABLES = [
  'm3_lit_source',
  'm3_lit_strategy',
  'm3_lit_strategy_term',
  'm3_lit_strategy_query',
  'm3_lit_run',
  'm3_article',
  'm3_article_hit',
  'm3_screening',
  'm3_article_outcome',
  'm3_article_copy',
  'm3_copyright_licence',
  'm3_local_source_review',
  'm3_period_summary',
];

describe.skipIf(!hasDatabase)('M3-01 Prisma : veille bibliographique (PostgreSQL)', () => {
  let db: ScratchDb;
  let c: pg.Client;

  async function strategy(opts: { status?: string; freq?: number; just?: string | null } = {}) {
    const id = nextId();
    await c.query(
      `INSERT INTO m3_lit_strategy (id, substance_id, version, status, frequency_days, risk_justification,
         relevance_criteria, author_id, updated_at)
       VALUES ($1, $2, (SELECT COALESCE(MAX(version), 0) + 1 FROM m3_lit_strategy WHERE substance_id = $2),
         $3::"M3StrategyStatus", $4, $5, 'SYNTH critères', $6, now())`,
      [id, REF.substance, opts.status ?? 'draft', opts.freq ?? 7, opts.just ?? null, REF.author],
    );
    return id;
  }

  async function article(): Promise<string> {
    const id = nextId();
    await c.query(
      `INSERT INTO m3_article (id, fingerprint, title, authors, first_retrieved_at, updated_at)
       VALUES ($1, $2, 'SYNTH titre', '[]', now(), now())`,
      [id, HASH],
    );
    return id;
  }

  beforeAll(async () => {
    db = await createScratchDb('m3_init');
    await migrateDeploy(db.url);
    c = await connect(db.url);
    await c.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
         ($1, 'https://login.example.test', 'synth-m3-a', 'synth-a@exemple.test', 'SYNTH A', now()),
         ($2, 'https://login.example.test', 'synth-m3-h', 'synth-h@exemple.test', 'SYNTH H', now())`,
      [REF.author, REF.head],
    );
    await c.query(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at) VALUES ($1, 'synthétine', 'synthetine', 'none', 'none', now())`,
      [REF.substance],
    );
    await seedM3Sources(c);
  }, 120_000);

  afterAll(async () => {
    await c?.end();
    await db?.drop();
  });

  it('crée les 13 tables de M3 (M3-01 et M3-14)', async () => {
    const { rows } = await c.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'm3\\_%'`,
    );
    expect(rows.map((r) => r.table_name).sort()).toEqual([...TABLES].sort());
  });

  it('amorçage idempotent des sources (PubMed, Embase, revues locales provisoires)', async () => {
    await seedM3Sources(c);
    const { rows } = await c.query<{ n: string }>(`SELECT count(*) AS n FROM m3_lit_source`);
    expect(Number(rows[0]!.n)).toBe(M3_SEED_SOURCES.length);
    const embase = await c.query(`SELECT access_mode FROM m3_lit_source WHERE code = 'embase'`);
    expect(embase.rows[0]).toEqual({ access_mode: 'manual_import' });
  });

  it('clé étrangère SQL vers substances', async () => {
    const msg = await pgError(
      c.query(
        `INSERT INTO m3_lit_strategy (id, substance_id, version, relevance_criteria, author_id, updated_at)
         VALUES ($1, $2, 1, 'x', $3, now())`,
        [nextId(), nextId(), REF.author],
      ),
    );
    expect(msg).toContain('m3_lit_strategy_substance_xfk');
  });

  it('REQ-M3-001 : fréquence > 14 j refusée sans justification', async () => {
    expect(await pgError(strategy({ freq: 21 }))).toContain('m3_lit_strategy_frequency_check');
    await strategy({ freq: 21, just: 'SYNTH justification fondée sur le risque' });
  });

  it('une seule stratégie active par substance', async () => {
    await strategy({ status: 'active' });
    expect(await pgError(strategy({ status: 'active' }))).toContain(
      'm3_lit_strategy_one_active_per_substance',
    );
  });

  it('REQ-M3-008 : une exécution terminée exige son SearchRecord', async () => {
    const s = await strategy();
    const q = nextId();
    await c.query(
      `INSERT INTO m3_lit_strategy_query (id, strategy_id, source_id, query_text, query_hash)
       VALUES ($1, $2, $3, 'synthetine[tiab]', $4)`,
      [q, s, REF.pubmed, HASH],
    );
    const ins = (status: string, from = '2027-01-01', to = '2027-01-07') =>
      c.query(
        `INSERT INTO m3_lit_run (id, strategy_id, query_id, source_id, window_from, window_to, date_field,
           scheduled_for, status, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'edat', now(), $7::"M3RunStatus", now())`,
        [nextId(), s, q, REF.pubmed, from, to, status],
      );
    expect(await pgError(ins('completed'))).toContain('m3_lit_run_completed_search_record_check');
    expect(await pgError(ins('scheduled', '2027-01-08', '2027-01-01'))).toContain(
      'm3_lit_run_window_check',
    );
    await ins('scheduled');
  });

  it('REQ-M3-009 : un cas non valide précise le critère manquant ; un cas valide a son jour 0', async () => {
    const a = await article();
    const ins = (type: string, extra = '') =>
      c.query(
        `INSERT INTO m3_article_outcome (id, article_id, substance_id, type, proposed_by_id, updated_at${extra ? ', ' + extra.split('=')[0] : ''})
         VALUES ($1, $2, $3, $4::"M3OutcomeType", $5, now()${extra ? ", '" + extra.split('=')[1] + "'" : ''})`,
        [nextId(), a, REF.substance, type, REF.author],
      );
    expect(await pgError(ins('invalid_case'))).toContain('m3_article_outcome_invalid_check');
    expect(await pgError(ins('valid_case'))).toContain('m3_article_outcome_valid_day0_check');
    expect(await pgError(ins('excluded_not_own_product'))).toContain(
      'm3_article_outcome_excluded_check',
    );
    await ins('invalid_case', 'missing_criterion=patient');
  });

  it('REQ-M3-023 : un texte intégral exige une voie d’obtention', async () => {
    const a = await article();
    const file = nextId();
    await c.query(
      `INSERT INTO file_objects (id, bucket, object_key, sha256, size_bytes, mime, uploaded_by)
       VALUES ($1, 'synth', $2, $3, 10, 'application/pdf', $4)`,
      [file, `k-${file}`, HASH, REF.author],
    );
    expect(
      await pgError(
        c.query(`INSERT INTO m3_article_copy (id, article_id, attachment_id) VALUES ($1, $2, $3)`, [
          nextId(),
          a,
          file,
        ]),
      ),
    ).toContain('m3_article_copy_channel_check');
    await c.query(
      `INSERT INTO m3_article_copy (id, article_id, attachment_id, acquisition_channel) VALUES ($1, $2, $3, 'subscription')`,
      [nextId(), a, file],
    );
  });

  it('REQ-M3-016 : aucune suppression physique ; notices en ajout seulement', async () => {
    expect(await pgError(c.query(`DELETE FROM m3_lit_source`))).toMatch(
      /BIOVIGIL|interdit|forbid/i,
    );
    expect(await pgError(c.query(`DELETE FROM m3_article`))).toMatch(/BIOVIGIL|interdit|forbid/i);
  });
});
