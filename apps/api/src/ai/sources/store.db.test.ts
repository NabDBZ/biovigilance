// IA-01 L3 : dépôt PostgreSQL des sources IA et lecteurs M3/M5 réels, sur une base jetable
// migrée depuis 0001_core. Idempotence, intégrité des décalages après relecture, aucune lecture
// du contact chiffré de l'auteur. Données 100 % synthétiques.
import type { TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AI_SOURCES_CONFIG } from './config/sources.config.js';
import { PdfJsTextExtractor } from './extract/pdf-text.js';
import { AiSourcesService, sha256 } from './ingestion.service.js';
import { PrismaM3ArticleReader, PrismaM5NoticeReader, type SourceReadDb } from './readers.js';
import { splitMonograph } from './split/monograph.js';
import { PrismaAiSourceStore } from './store.js';
import {
  LEGACY_EN_MONOGRAPH,
  STRUCTURED_ABSTRACT,
  buildMonographPdf,
} from './test-support/fixtures.js';
import { fakePlatform, serviceCtx } from './test-support/memory.js';
import { createAiScratchDb, hasDatabase, type AiScratchDb } from './test-support/scratch-db.js';

const USER = '019acb00-0000-7000-9000-0000000a1300';
const ARTICLE = '019acb00-0000-7000-9000-0000000a1301' as UUID;
const ALL = [aiSources.AI_SOURCE_INGEST_PERMISSION, aiSources.AI_SOURCE_READ_PERMISSION];

describe.skipIf(!hasDatabase)('IA-01 L3 dépôt PostgreSQL des sources', () => {
  let db: AiScratchDb;
  let service: AiSourcesService;
  let audits: unknown[];

  beforeAll(async () => {
    db = await createAiScratchDb('l3');
    await db.client.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-ia', 'synth-ia@exemple.test', 'SYNTH IA', now())`,
      [USER],
    );
    // Article M3 synthétique, avec un contact d'auteur (octets factices) qui ne doit jamais être lu.
    await db.client.query(
      `INSERT INTO m3_article (id, pmid, fingerprint, title, abstract, authors,
         corresponding_author_contact, language, journal, journal_abbrev, pub_date, pub_year,
         volume, issue, pages, first_retrieved_at, updated_at)
       VALUES ($1, '90000001', $2, $3, $4,
         '[{"last":"Synth","fore":"Alpha Beta","affiliation":"Hôpital fictif"},{"name":"SYNTH A"}]',
         '\\xdeadbeef', 'eng', 'Synthetic Journal', 'Synth J', '2025 Mar 4', 2025, '12', '3',
         '101-9', now(), now())`,
      [ARTICLE, 'f'.repeat(64), STRUCTURED_ABSTRACT.title, STRUCTURED_ABSTRACT.abstract],
    );
    await db.client.query(
      `INSERT INTO m5_recall (nid, title, url, organization, product, issue, last_updated, archived,
         lang, content_hash)
       VALUES ('SYN-1', 'Synthetic recall', 'https://recalls.example.test/SYN-1', 'Fictitious Pharma',
         'Velquorastat 10 mg', 'Labelling error (synthetic).', now(), false, 'en', 'h')`,
    );
    const fake = fakePlatform();
    audits = fake.audits;
    const prisma = db.prisma;
    service = new AiSourcesService({
      platform: {
        ...fake.platform,
        transactions: {
          run: (ctx, fn) =>
            prisma.$transaction((tx) =>
              fn({ ...ctx, tx: tx as unknown as TxClient } as TxRequestContext),
            ),
        },
      },
      store: new PrismaAiSourceStore(prisma),
      extractor: new PdfJsTextExtractor(),
      m3: new PrismaM3ArticleReader(prisma as unknown as SourceReadDb),
      m5: new PrismaM5NoticeReader(prisma as unknown as SourceReadDb),
      config: AI_SOURCES_CONFIG,
    });
  }, 180_000);

  afterAll(async () => {
    await db?.close();
  });

  it('M3 réel : titre, résumé et bibliographie (sans affiliation) ; passages ; idempotent', async () => {
    const reader = new PrismaM3ArticleReader(db.prisma as unknown as SourceReadDb);
    const article = await reader.get(ARTICLE);
    expect(Object.keys(article!).sort()).toEqual(
      ['abstract', 'bibliographic', 'doi', 'id', 'language', 'pmid', 'title'].sort(),
    );
    expect(article?.bibliographic).toEqual({
      authors: ['Synth AB'],
      journal: 'Synth J',
      publishedOn: '2025-03-04',
      volume: '12',
      issue: '3',
      pages: '101-9',
    });
    expect(JSON.stringify(article)).not.toMatch(/Hôpital|deadbeef/);
    const ctx = serviceCtx(ALL);
    const first = await service.ingestPubmedAbstract(ctx, { m3ArticleId: ARTICLE });
    expect(first).toMatchObject({ created: true, passageCount: 4 });
    expect(first.document).toMatchObject({
      publishedOn: '2025-03-04',
      bibliographic: { authors: ['Synth AB'], journal: 'Synth J', pages: '101-9' },
    });
    const second = await service.ingestPubmedAbstract(ctx, { m3ArticleId: ARTICLE });
    expect(second).toMatchObject({ created: false, passageCount: 4 });
    expect(second.document.bibliographic).toEqual(first.document.bibliographic);
    expect(second.document.id).toBe(first.document.id);
    const { rows } = await db.client.query(`SELECT count(*)::int AS n FROM ai_source_document`);
    expect(rows[0].n).toBe(1);
    expect(audits).toHaveLength(1);
  });

  it('M5 réel : avis public, un passage par paragraphe', async () => {
    const r = await service.ingestNotice(serviceCtx(ALL), {
      m5NoticeRef: 'recall:SYN-1',
      licence: 'Synthetic open licence',
    });
    expect(r).toMatchObject({ created: true, passageCount: 3 });
  });

  it('PDF multipage : relecture exacte des décalages et intégrité depuis la base', async () => {
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const { pages, extractor } = await new PdfJsTextExtractor().extract(pdf);
    const split = splitMonograph(pages, AI_SOURCES_CONFIG.monograph, { target: 1200, max: 2400 });
    const ctx = serviceCtx(ALL);
    const r = await service.ingest(ctx, {
      type: 'pmc_oa_article',
      origin: { pmid: '90000009' },
      title: 'Synthetic open-access article (PDF)',
      language: 'en',
      licence: 'CC-BY-4.0 (synthetic)',
      url: null,
      sha256: sha256(pdf),
      extractor,
      pages: pages.map((p) => p.text),
      passages: split.passages,
    });
    expect(r.created).toBe(true);
    let cursor: string | undefined;
    let count = 0;
    do {
      const page = await service.listPassages(ctx, r.document.id, {
        ...(cursor ? { cursor } : {}),
        limit: 4,
      });
      for (const p of page.items) {
        const detail = await service.getPassage(ctx, p.id);
        expect(detail.integrityOk, p.text).toBe(true);
        expect(detail.pages.map((x) => x.pageNumber)).toEqual([p.pageStart]);
        expect(detail.pages[0]!.text.slice(p.charStart, p.charEnd)).toBe(p.text);
        count += 1;
      }
      cursor = page.nextCursor;
    } while (cursor);
    expect(count).toBe(split.passages.length);
  });

  it('la base refuse toute modification d’un passage enregistré', async () => {
    await expect(db.client.query(`UPDATE ai_source_passage SET text = 'x'`)).rejects.toThrow(
      /BIOVIGIL_APPEND_ONLY/,
    );
  });
});
