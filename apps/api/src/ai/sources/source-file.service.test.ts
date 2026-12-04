/**
 * Intégration M0 des demandes IA L5 et L6 : fichier PDF d'une source (`aiGetSourceFile`),
 * date de révision, date de publication et métadonnées bibliographiques. Données synthétiques.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { ObjectStore, UUID } from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { AI_SOURCES_CONFIG } from './config/sources.config.js';
import { PdfJsTextExtractor } from './extract/pdf-text.js';
import { BIBLIOGRAPHIC_SOURCE_SELECT, readBibliographicSources } from './bibliography.js';
import { AiSourcesService, type SourceDraft } from './ingestion.service.js';
import { M3_ARTICLE_AUTHORS_SELECT, type M3ArticleReader, type M5NoticeReader } from './readers.js';
import { LEGACY_EN_MONOGRAPH, buildMonographPdf } from './test-support/fixtures.js';
import { MemoryAiSourceStore, fakePlatform, serviceCtx } from './test-support/memory.js';

const READ = aiSources.AI_SOURCE_READ_PERMISSION;
const ALL = [aiSources.AI_SOURCE_INGEST_PERMISSION, READ];
const ARTICLE_ID = '019acb00-0000-7000-9000-00000000b301' as UUID;
const COPY_ID = '019acb00-0000-7000-9000-00000000b309' as UUID;
const DOC_VERSION_ID = '019acb00-0000-7000-9000-00000000b302' as UUID;

const sha = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Stockage objet en mémoire. */
function memoryStorage() {
  const files = new Map<string, Uint8Array>();
  const storage: Pick<ObjectStore, 'put' | 'get'> = {
    put: async (_ctx, input) => {
      const bytes = input.bytes as Uint8Array;
      const fileId = randomUUID() as UUID;
      files.set(fileId, bytes);
      return { fileId, sha256: sha(bytes) };
    },
    get: async (_ctx, fileId) => {
      const bytes = files.get(fileId);
      if (!bytes) throw new Error('absent');
      return {
        stream: new ReadableStream({
          start(c) {
            c.enqueue(bytes);
            c.close();
          },
        }),
        mime: 'application/pdf',
        sha256: sha(bytes),
      };
    },
  };
  return { storage, files };
}

const m3: M3ArticleReader = {
  get: async (id) =>
    id === ARTICLE_ID
      ? {
          id,
          pmid: '90000011',
          doi: null,
          title: 'Synthetic cohort of velquorastat users',
          abstract: 'Synthetic abstract. No patient data.',
          language: 'eng',
          bibliographic: {
            authors: ['Fictif AB', 'Exemple C'],
            journal: 'Synth J',
            publishedOn: '2025-03',
            volume: '12',
            issue: '3',
            pages: '101-9',
          },
        }
      : null,
};
const m5: M5NoticeReader = {
  get: async (ref) =>
    ref === 'hc_announcement:019acb00-0000-7000-9000-00000000b303'
      ? {
          kind: 'hc_announcement',
          ref,
          title: 'Synthetic advisory',
          url: 'https://hc.example.test/a',
          language: 'und',
          publishedOn: '2026-11-30',
          fields: [{ key: 'title', text: 'Synthetic advisory' }],
        }
      : null,
};

function setup(opts: { enabled?: boolean; storage?: boolean } = {}) {
  const store = new MemoryAiSourceStore();
  const fake = fakePlatform(opts);
  const mem = memoryStorage();
  const service = new AiSourcesService({
    platform: { ...fake.platform, ...(opts.storage === false ? {} : { storage: mem.storage }) },
    store,
    extractor: new PdfJsTextExtractor(),
    m3,
    m5,
    config: AI_SOURCES_CONFIG,
  });
  return { store, service, mem, ...fake };
}

describe('IA-01 L6 : PDF d’une source (GET /api/v1/m2/ai/sources/{id}/file)', () => {
  it('REQ-IA-014 REQ-IA-015 monographie : PDF conservé, servi à l’identique, lecture auditée ; date de révision', async () => {
    const { service, audits, mem } = setup();
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const { document } = await service.ingestMonograph(
      serviceCtx(ALL),
      {
        documentVersionId: DOC_VERSION_ID,
        title: 'Velquorastat — synthetic product monograph',
        language: 'en',
        revisedOn: '2021-10-18',
      },
      pdf,
    );
    expect(document).toMatchObject({ revisedOn: '2021-10-18', hasFile: true, m3CopyId: null });
    expect(mem.files.size).toBe(1);
    const out = await service.getFile(serviceCtx([READ]), document.id);
    expect(out.kind).toBe('file');
    if (out.kind !== 'file') return;
    expect(out.mime).toBe('application/pdf');
    expect(sha(out.bytes)).toBe(document.sha256);
    expect(audits.at(-1)).toMatchObject({
      action: 'export',
      entity: { module: 'm2', type: 'ai_source_document', id: document.id },
      metadata: { kind: 'view', target: 'file', sha256: document.sha256 },
    });
  });

  it('REQ-IA-014 fichier altéré dans le stockage : refus (empreinte), aucune lecture auditée', async () => {
    const { service, audits, mem } = setup();
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const { document } = await service.ingestMonograph(
      serviceCtx(ALL),
      { documentVersionId: DOC_VERSION_ID, title: 'M', language: 'en' },
      pdf,
    );
    const [fileId] = [...mem.files.keys()];
    mem.files.set(fileId!, new TextEncoder().encode('%PDF-1.7 altéré'));
    const before = audits.length;
    await expect(service.getFile(serviceCtx([READ]), document.id)).rejects.toMatchObject({
      code: 'INVALID_STATE',
      i18nKey: 'm2.errors.ai_source_file_integrity',
    });
    expect(audits).toHaveLength(before);
  });

  it('copie M3 : redirection vers la vue filigranée de M3, auditée', async () => {
    const { service, audits } = setup();
    const pages = ['Synthetic full text page 1.'];
    const draft: SourceDraft = {
      type: 'pmc_oa_article',
      origin: { pmid: '90000012', m3ArticleId: ARTICLE_ID },
      title: 'Synthetic PMC article',
      language: 'en',
      licence: 'CC BY 4.0',
      url: null,
      sha256: sha('synthetic-copy'),
      extractor: 'text;page-text-v1',
      pages,
      passages: [
        {
          sectionPath: ['Body'],
          pageStart: 1,
          pageEnd: 1,
          charStart: 0,
          charEnd: pages[0]!.length,
          text: pages[0]!,
        },
      ],
      m3CopyId: COPY_ID,
    };
    const { document } = await service.ingest(serviceCtx(ALL), draft);
    expect(document).toMatchObject({ m3CopyId: COPY_ID, hasFile: true });
    expect(await service.getFile(serviceCtx([READ]), document.id)).toEqual({
      kind: 'redirect',
      location: `/api/v1/m3/copies/${COPY_ID}/view`,
    });
    expect(audits.at(-1)).toMatchObject({
      action: 'export',
      metadata: { kind: 'view', target: 'm3_copy', m3CopyId: COPY_ID },
    });
  });

  it('source sans PDF : 404 ; flag désactivé ou permission absente : refus', async () => {
    const { service, state } = setup();
    const { document } = await service.ingestPubmedAbstract(serviceCtx(ALL), {
      m3ArticleId: ARTICLE_ID,
    });
    expect(document.hasFile).toBe(false);
    await expect(service.getFile(serviceCtx([READ]), document.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      i18nKey: 'm2.errors.ai_source_without_file',
    });
    await expect(service.getFile(serviceCtx([]), document.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    state.enabled = false;
    await expect(service.getFile(serviceCtx([READ]), document.id)).rejects.toMatchObject({
      code: 'INVALID_STATE',
      i18nKey: 'm2.errors.ai_disabled',
    });
  });

  it('fichier fourni qui ne correspond pas à l’empreinte : refusé', async () => {
    const { service } = setup();
    await expect(
      service.ingest(serviceCtx(ALL), {
        type: 'pmc_oa_article',
        origin: { pmid: '90000013' },
        title: 'T',
        language: 'en',
        licence: 'CC BY 4.0',
        url: null,
        sha256: sha('autre contenu'),
        extractor: 'x',
        pages: ['Texte.'],
        passages: [],
        file: new TextEncoder().encode('%PDF-1.7 synthétique'),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', i18nKey: 'm2.errors.ai_file_hash_mismatch' });
  });
});

describe('IA-01 L5/L6 : métadonnées des sources', () => {
  it('résumé PubMed : bibliographie et date de publication lues dans M3', async () => {
    const { service, audits } = setup();
    const { document } = await service.ingestPubmedAbstract(serviceCtx(ALL), {
      m3ArticleId: ARTICLE_ID,
    });
    expect(document).toMatchObject({
      publishedOn: '2025-03',
      revisedOn: null,
      bibliographic: {
        authors: ['Fictif AB', 'Exemple C'],
        journal: 'Synth J',
        publishedOn: '2025-03',
        volume: '12',
        issue: '3',
        pages: '101-9',
      },
    });
    expect(aiSources.aiSourceDocumentSchema.parse(document)).toEqual(document);
    // L'audit de création ne reprend pas les auteurs.
    expect(JSON.stringify(audits)).not.toContain('Fictif');
  });

  it('auteurs non conservés dans la table IA : relus dans M3 à chaque lecture', async () => {
    const { service, store } = setup();
    const { document } = await service.ingestPubmedAbstract(serviceCtx(ALL), {
      m3ArticleId: ARTICLE_ID,
    });
    const row = await store.getDocument(document.id);
    expect(JSON.stringify(row)).not.toContain('Fictif');
    const again = await service.ingestPubmedAbstract(serviceCtx(ALL), { m3ArticleId: ARTICLE_ID });
    expect(again.created).toBe(false);
    expect(again.document.bibliographic?.authors).toEqual(['Fictif AB', 'Exemple C']);
  });

  it('annexe 7 : auteurs lus dans M3 (noms NLM seulement), revue et pages dans la source', async () => {
    const calls: unknown[] = [];
    const sources = await readBibliographicSources(
      {
        aiSourceDocument: {
          findMany: async (args) => {
            calls.push(args);
            return [
              {
                id: 'a',
                type: 'pubmed_abstract',
                title: 'Synthetic article',
                pmid: '90000011',
                doi: null,
                publishedOn: '2025-03',
                m3ArticleId: ARTICLE_ID,
                bibJournal: 'Synth J',
                bibVolume: '12',
                bibIssue: null,
                bibPages: '101-9',
              },
              {
                id: 'b',
                type: 'product_monograph',
                title: 'Synthetic monograph',
                pmid: null,
                doi: null,
                publishedOn: null,
                m3ArticleId: null,
                bibJournal: null,
                bibVolume: null,
                bibIssue: null,
                bibPages: null,
              },
            ];
          },
        },
        m3Article: {
          findMany: async (args) => {
            calls.push(args);
            return [
              {
                id: ARTICLE_ID,
                authors: [{ last: 'Fictif', fore: 'Anne Béa', affiliation: 'Hôpital fictif' }],
              },
            ];
          },
        },
      },
      ['a', 'b'],
    );
    expect(calls).toEqual([
      { where: { id: { in: ['a', 'b'] } }, select: BIBLIOGRAPHIC_SOURCE_SELECT },
      { where: { id: { in: [ARTICLE_ID] } }, select: M3_ARTICLE_AUTHORS_SELECT },
    ]);
    expect(Object.keys(M3_ARTICLE_AUTHORS_SELECT).sort()).toEqual(['authors', 'id']);
    expect(sources).toEqual([
      {
        id: 'a',
        type: 'pubmed_abstract',
        title: 'Synthetic article',
        authors: ['Fictif AB'],
        journal: 'Synth J',
        publishedOn: '2025-03',
        volume: '12',
        pages: '101-9',
        pmid: '90000011',
      },
      { id: 'b', type: 'product_monograph', title: 'Synthetic monograph' },
    ]);
    expect(JSON.stringify(sources)).not.toContain('Hôpital');
  });

  it('avis de Santé Canada : date de publication ; sans bibliographie', async () => {
    const { service } = setup();
    const { document } = await service.ingestNotice(serviceCtx(ALL), {
      m5NoticeRef: 'hc_announcement:019acb00-0000-7000-9000-00000000b303',
      licence: 'Open Government Licence – Canada',
    });
    expect(document).toMatchObject({ publishedOn: '2026-11-30', bibliographic: null });
  });

  it('sans stockage objet : la monographie est enregistrée sans fichier', async () => {
    const { service } = setup({ storage: false });
    const pdf = await buildMonographPdf(LEGACY_EN_MONOGRAPH);
    const { document } = await service.ingestMonograph(
      serviceCtx(ALL),
      { documentVersionId: DOC_VERSION_ID, title: 'M', language: 'en' },
      pdf,
    );
    expect(document.hasFile).toBe(false);
  });
});
