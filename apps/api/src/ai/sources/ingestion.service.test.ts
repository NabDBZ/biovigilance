// IA-01 L3 : service d'ingestion des sources — flag, liste blanche, idempotence par sha256,
// audit des créations, contrôle d'intégrité et absence de lecture des champs PII.
// Données 100 % synthétiques.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { UUID } from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { AI_SOURCES_CONFIG } from './config/sources.config.js';
import { PdfJsTextExtractor } from './extract/pdf-text.js';
import { AiSourcesService, sha256, type SourceDraft } from './ingestion.service.js';
import {
  M3_ARTICLE_BIBLIOGRAPHIC_SELECT,
  M3_ARTICLE_SELECT,
  PrismaM3ArticleReader,
  nlmAuthorName,
  partialIsoDate,
  PrismaM5NoticeReader,
  type M3ArticleReader,
  type M5NoticeReader,
} from './readers.js';
import {
  LEGACY_EN_MONOGRAPH,
  STRUCTURED_ABSTRACT,
  buildMonographPdf,
} from './test-support/fixtures.js';
import { MemoryAiSourceStore, fakePlatform, serviceCtx } from './test-support/memory.js';

const ARTICLE_ID = '019acb00-0000-7000-9000-00000000a301' as UUID;
const DOC_VERSION_ID = '019acb00-0000-7000-9000-00000000a302' as UUID;
const ALL = [aiSources.AI_SOURCE_INGEST_PERMISSION, aiSources.AI_SOURCE_READ_PERMISSION];

const m3: M3ArticleReader = {
  get: async (id) =>
    id === ARTICLE_ID
      ? {
          id,
          pmid: '90000001',
          doi: '10.9999/synthetic.0001',
          title: STRUCTURED_ABSTRACT.title,
          abstract: STRUCTURED_ABSTRACT.abstract,
          language: 'eng',
        }
      : null,
};
const m5: M5NoticeReader = {
  get: async (ref) =>
    ref === 'recall:SYN-1'
      ? {
          kind: 'recall',
          ref,
          title: 'Synthetic recall of Velquorastat',
          url: 'https://recalls.example.test/SYN-1',
          language: 'en',
          fields: [
            { key: 'title', text: 'Synthetic recall of Velquorastat' },
            { key: 'product', text: 'Velquorastat 10 mg (fictitious)' },
            { key: 'issue', text: 'Labelling error (synthetic).' },
            { key: 'category', text: null },
          ],
        }
      : null,
};

function setup(opts: { enabled?: boolean } = {}) {
  const store = new MemoryAiSourceStore();
  const fake = fakePlatform(opts);
  const service = new AiSourcesService({
    platform: fake.platform,
    store,
    extractor: new PdfJsTextExtractor(),
    m3,
    m5,
    config: AI_SOURCES_CONFIG,
  });
  return { store, service, ...fake };
}

const monographInput = {
  documentVersionId: DOC_VERSION_ID,
  title: 'Velquorastat — synthetic product monograph',
  language: 'en',
};

describe('IA-01 L3 service d’ingestion', () => {
  it('REQ-IA-001 flag désactivé (valeur prudente) : ingestion et lecture refusées', async () => {
    const { service, state } = setup({ enabled: false });
    await expect(
      service.ingestPubmedAbstract(serviceCtx(ALL), { m3ArticleId: ARTICLE_ID }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE', i18nKey: 'm2.errors.ai_disabled' });
    await expect(service.getPassage(serviceCtx(ALL), ARTICLE_ID)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(state.flagReads).toContain('m2.ai.asr_drafting.enabled');
  });

  it('REQ-IA-002 permission exigée', async () => {
    const { service } = setup();
    await expect(
      service.ingestPubmedAbstract(serviceCtx([]), { m3ArticleId: ARTICLE_ID }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('monographie : passages localisés, audit de la création, idempotence par sha256', async () => {
    const { service, store, audits } = setup();
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const first = await service.ingestMonograph(serviceCtx(ALL), monographInput, pdf);
    expect(first.created).toBe(true);
    expect(first.document.type).toBe('monograph');
    expect(first.document.sha256).toBe(sha256(pdf));
    expect(first.document.origin).toEqual({ documentVersionId: DOC_VERSION_ID });
    expect(first.document.pageCount).toBe(6);
    expect(first.passageCount).toBe(store.passages.length);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'create',
      entity: { module: 'm2', type: 'ai_source_document', id: first.document.id },
    });
    // L'audit ne contient pas le texte de la source.
    expect(JSON.stringify(audits[0])).not.toContain('liver enzymes');

    const again = await service.ingestMonograph(serviceCtx(ALL), monographInput, pdf);
    expect(again).toMatchObject({ created: false, passageCount: first.passageCount });
    expect(again.document.id).toBe(first.document.id);
    expect(store.docs).toHaveLength(1);
    expect(audits).toHaveLength(1);
  });

  it('REQ-IA-014 lecture : passages ordonnés et paginés ; passage + pages, intégrité vérifiée', async () => {
    const { service, store } = setup();
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const { document } = await service.ingestMonograph(serviceCtx(ALL), monographInput, pdf);
    const read = serviceCtx([aiSources.AI_SOURCE_READ_PERMISSION]);
    const page1 = await service.listPassages(read, document.id, { limit: 3 });
    expect(page1.items.map((p) => p.ordinal)).toEqual([0, 1, 2]);
    expect(page1.nextCursor).toBe('2');
    const page2 = await service.listPassages(read, document.id, {
      cursor: page1.nextCursor!,
      limit: 200,
    });
    expect(page2.items[0]!.ordinal).toBe(3);
    expect(page2.nextCursor).toBeUndefined();
    expect(aiSources.aiSourcePassageListSchema.parse(page2)).toBeTruthy();

    const hep = store.passages.find((p) => p.text.includes('mild renal impairment'))!;
    const detail = await service.getPassage(read, hep.id);
    expect(aiSources.aiSourcePassageDetailSchema.parse(detail)).toBeTruthy();
    expect(detail.integrityOk).toBe(true);
    expect(detail.passage.sectionPath).toEqual(['PART I', 'WARNINGS AND PRECAUTIONS', 'Renal']);
    expect(detail.pages.map((p) => p.pageNumber)).toEqual([4]);
    expect(detail.pages[0]!.text.slice(hep.charStart, hep.charEnd)).toBe(hep.text);

    // Passage altéré : l'intégrité n'est plus vérifiée.
    hep.text = `${hep.text} (altered)`;
    expect((await service.getPassage(read, hep.id)).integrityOk).toBe(false);
  });

  it('résumé PubMed lu depuis M3 : rubriques, langue, URL ; idempotent', async () => {
    const { service, store } = setup();
    const r = await service.ingestPubmedAbstract(serviceCtx(ALL), { m3ArticleId: ARTICLE_ID });
    expect(r.document).toMatchObject({
      type: 'pubmed_abstract',
      language: 'en',
      url: 'https://pubmed.ncbi.nlm.nih.gov/90000001/',
      origin: { m3ArticleId: ARTICLE_ID, pmid: '90000001', doi: '10.9999/synthetic.0001' },
    });
    expect(store.passages.map((p) => p.sectionPath.join(' › '))).toEqual([
      'Title',
      'Abstract › Background',
      'Abstract › Case presentation',
      'Abstract › Conclusions',
    ]);
    const again = await service.ingestPubmedAbstract(serviceCtx(ALL), { m3ArticleId: ARTICLE_ID });
    expect(again.created).toBe(false);
    expect(store.docs).toHaveLength(1);
  });

  it('avis public M5 : un passage par paragraphe', async () => {
    const { service, store } = setup();
    const r = await service.ingestNotice(serviceCtx(ALL), {
      m5NoticeRef: 'recall:SYN-1',
      licence: 'Synthetic open licence',
    });
    expect(r.document).toMatchObject({ type: 'hc_public_notice', language: 'en' });
    expect(store.passages.map((p) => p.sectionPath)).toEqual([
      ['Recall', 'Title'],
      ['Recall', 'Product'],
      ['Recall', 'Issue'],
    ]);
    await expect(
      service.ingestNotice(serviceCtx(ALL), { m5NoticeRef: 'recall:NONE', licence: 'x' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('REQ-IA-003 refuse les types hors liste blanche (Embase, PDF sous licence, cas individuels)', async () => {
    const { service, store, audits } = setup();
    const draft: SourceDraft = {
      type: 'embase_abstract',
      origin: { pmid: '90000002' },
      title: 'Synthetic',
      language: 'en',
      licence: 'all rights reserved',
      url: null,
      sha256: sha256('x'),
      extractor: 'text;page-text-v1',
      pages: ['Synthetic text.'],
      passages: [
        {
          sectionPath: ['Abstract'],
          pageStart: 1,
          pageEnd: 1,
          charStart: 0,
          charEnd: 15,
          text: 'Synthetic text.',
        },
      ],
    };
    for (const type of ['embase_abstract', 'licensed_pdf', 'icsr_case']) {
      await expect(service.ingest(serviceCtx(ALL), { ...draft, type })).rejects.toMatchObject({
        code: 'VALIDATION',
        i18nKey: 'm2.errors.ai_source_type_not_allowed',
      });
    }
    expect(store.docs).toHaveLength(0);
    expect(audits).toHaveLength(0);
    // Le même brouillon avec un type admis est accepté.
    const ok = await service.ingest(serviceCtx(ALL), { ...draft, type: 'pubmed_abstract' });
    expect(ok.created).toBe(true);
  });

  it('refuse des décalages qui ne reconstruisent pas exactement le passage', async () => {
    const { service } = setup();
    await expect(
      service.ingest(serviceCtx(ALL), {
        type: 'pubmed_abstract',
        origin: { pmid: '90000003' },
        title: 'Synthetic',
        language: 'en',
        licence: 'synthetic',
        url: null,
        sha256: sha256('y'),
        extractor: 'text;page-text-v1',
        pages: ['Synthetic text.'],
        passages: [
          {
            sectionPath: ['Abstract'],
            pageStart: 1,
            pageEnd: 1,
            charStart: 1,
            charEnd: 15,
            text: 'Synthetic text.',
          },
        ],
      }),
    ).rejects.toMatchObject({ i18nKey: 'm2.errors.ai_passage_offsets_mismatch' });
  });
});

describe('IA-01 L3 aucune lecture de champs PII', () => {
  it('M3 : projection explicite sur la liste blanche (jamais le contact de l’auteur)', async () => {
    const calls: unknown[] = [];
    const reader = new PrismaM3ArticleReader({
      m3Article: {
        findUnique: async (args) => {
          calls.push(args);
          return {
            id: ARTICLE_ID,
            pmid: null,
            doi: null,
            title: 'T',
            abstract: null,
            language: null,
            authors: [
              { last: 'Tremblay-Synth', fore: 'Éloïse Marie', affiliation: 'Hôpital fictif' },
              { last: 'Ng', fore: 'K' },
              { last: 'SYNTH Consortium' },
              { fore: 'Sans nom' },
            ],
            journal: 'Revue synthétique',
            journalAbbrev: 'Rev Synth',
            pubDate: '2026 Dec-2027 Jan',
            pubYear: 2026,
            volume: '12',
            issue: null,
            pages: '101-9',
          };
        },
      },
    });
    const article = await reader.get(ARTICLE_ID);
    expect(calls).toEqual([
      {
        where: { id: ARTICLE_ID },
        select: { ...M3_ARTICLE_SELECT, ...M3_ARTICLE_BIBLIOGRAPHIC_SELECT },
      },
    ]);
    expect(Object.keys(M3_ARTICLE_SELECT).sort()).toEqual(
      ['abstract', 'doi', 'id', 'language', 'pmid', 'title'].sort(),
    );
    expect(Object.keys(M3_ARTICLE_BIBLIOGRAPHIC_SELECT).sort()).toEqual(
      [
        'authors',
        'issue',
        'journal',
        'journalAbbrev',
        'pages',
        'pubDate',
        'pubYear',
        'volume',
      ].sort(),
    );
    // Noms au format NLM seulement : l'affiliation n'est jamais reprise.
    expect(article?.bibliographic).toEqual({
      authors: ['Tremblay-Synth EM', 'Ng K', 'SYNTH Consortium'],
      journal: 'Rev Synth',
      publishedOn: '2026-12',
      volume: '12',
      pages: '101-9',
    });
    expect(JSON.stringify(article)).not.toContain('Hôpital');
  });

  it('dates PubMed vers AAAA, AAAA-MM ou AAAA-MM-JJ', () => {
    expect(partialIsoDate('2027 Jan 5', null)).toBe('2027-01-05');
    expect(partialIsoDate('2027 Jan', null)).toBe('2027-01');
    expect(partialIsoDate('2025 Spring', null)).toBe('2025');
    expect(partialIsoDate('2026 Dec-2027 Jan', null)).toBe('2026-12');
    expect(partialIsoDate(null, 2024)).toBe('2024');
    expect(partialIsoDate(null, null)).toBeUndefined();
    expect(nlmAuthorName({ last: 'Côté', fore: 'Jean-Pierre' })).toBe('Côté JP');
    expect(nlmAuthorName({ fore: 'X' })).toBeUndefined();
  });

  it('M5 : projections explicites, champs publics seulement', async () => {
    const selects: Record<string, unknown>[] = [];
    const reader = new PrismaM5NoticeReader({
      m5Recall: {
        findUnique: async (args) => {
          selects.push(args.select);
          return null;
        },
      },
      m5Source: {
        findFirst: async (args) => {
          selects.push(args.select);
          return { id: 'src' };
        },
      },
      m5RegulatoryItem: {
        findFirst: async (args) => {
          selects.push(args.select);
          return null;
        },
      },
    });
    await reader.get('recall:SYN-1');
    await reader.get('hc_announcement:019acb00-0000-7000-9000-00000000a303');
    const keys = new Set(selects.flatMap((s) => Object.keys(s)));
    expect([...keys].sort()).toEqual(
      ['category', 'id', 'issue', 'lang', 'nid', 'product', 'publishedAt', 'title', 'url'].sort(),
    );
  });

  it('REQ-IA-003 le code du module ne lit ni contact, ni auteurs, ni notice brute, ni table M1', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter(
      (f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('test-support'),
    );
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(path.join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/correspondingAuthorContact\s*:|\.correspondingAuthorContact/);
      expect(src, f).not.toMatch(/rawRecord|\.icsr\w*\.|piiCrypto|decrypt|affiliation\s*:/);
      // La liste des auteurs n'est lue que par la projection bibliographique de `readers.ts`.
      if (f !== 'readers.ts') expect(src, f).not.toMatch(/\bauthors\s*:\s*true/);
    }
  });
});
