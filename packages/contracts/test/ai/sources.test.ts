/** Contrats IA-01 L3 : sources et passages (liste blanche, localisation, reconstruction, routes). */
import { describe, expect, it } from 'vitest';
import * as aiSources from '../../src/ai/index.js';
import { M2_MANIFEST } from '../../src/m2/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';

const {
  AI_SOURCE_ROUTES,
  AI_SOURCE_TYPES,
  aiPassageLocationSchema,
  aiSourceDocumentSchema,
  aiSourceTypeSchema,
  aiIngestNoticeInputSchema,
  sliceSourceText,
} = aiSources;

describe('IA-01 L3 contrats des sources', () => {
  it('liste blanche des types : les cinq types publics, rien d’autre', () => {
    expect([...AI_SOURCE_TYPES]).toEqual([
      'pubmed_abstract',
      'pmc_oa_article',
      'monograph',
      'hc_public_notice',
      'snapshot_aggregate',
    ]);
    for (const banned of ['embase_abstract', 'licensed_pdf', 'icsr_case', 'line_listing', '']) {
      expect(aiSourceTypeSchema.safeParse(banned).success, banned).toBe(false);
    }
  });

  it('refuse une source d’un type hors liste', () => {
    const base = {
      id: '019acb00-0000-7000-9000-000000000001',
      type: 'pubmed_abstract',
      origin: { pmid: '90000001' },
      title: 'Synthetic',
      language: 'en',
      licence: 'synthetic',
      url: null,
      sha256: 'a'.repeat(64),
      pageCount: 1,
      extractor: 'text;page-text-v1',
      retrievedAt: '2026-12-04T12:00:00Z',
      createdAt: '2026-12-04T12:00:00Z',
    };
    expect(aiSourceDocumentSchema.safeParse(base).success).toBe(true);
    expect(aiSourceDocumentSchema.safeParse({ ...base, type: 'embase_abstract' }).success).toBe(
      false,
    );
    expect(aiSourceDocumentSchema.safeParse({ ...base, authorContact: 'x' }).success).toBe(false);
  });

  it('valide la référence d’avis M5', () => {
    expect(
      aiIngestNoticeInputSchema.safeParse({ m5NoticeRef: 'recall:SYN-1', licence: 'x' }).success,
    ).toBe(true);
    expect(
      aiIngestNoticeInputSchema.safeParse({ m5NoticeRef: 'm1:case', licence: 'x' }).success,
    ).toBe(false);
  });

  it('localisation cohérente et reconstruction exacte, sur une ou plusieurs pages', () => {
    expect(
      aiPassageLocationSchema.safeParse({ pageStart: 2, pageEnd: 1, charStart: 0, charEnd: 1 })
        .success,
    ).toBe(false);
    expect(
      aiPassageLocationSchema.safeParse({ pageStart: 1, pageEnd: 1, charStart: 5, charEnd: 2 })
        .success,
    ).toBe(false);
    const pages = ['Alpha beta\ngamma', 'delta\nepsilon', 'zeta eta'];
    expect(sliceSourceText(pages, { pageStart: 1, pageEnd: 1, charStart: 6, charEnd: 10 })).toBe(
      'beta',
    );
    expect(sliceSourceText(pages, { pageStart: 1, pageEnd: 3, charStart: 11, charEnd: 4 })).toBe(
      'gamma\ndelta\nepsilon\nzeta',
    );
    expect(() =>
      sliceSourceText(pages, { pageStart: 4, pageEnd: 4, charStart: 0, charEnd: 1 }),
    ).toThrow(RangeError);
  });

  it('routes de lecture sous /api/v1/m2/ai, documentées en OpenAPI', () => {
    expect(AI_SOURCE_ROUTES.map((r) => `${r.method} ${r.path}`)).toEqual([
      'get /api/v1/m2/ai/sources/{documentId}/passages',
      'get /api/v1/m2/ai/passages/{passageId}',
      'get /api/v1/m2/ai/sources/{documentId}/file',
    ]);
    const doc = generateOpenApiDocument([...AI_SOURCE_ROUTES], {
      title: 't',
      version: '0',
    }) as unknown as {
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
    };
    expect(Object.keys(doc.paths)).toHaveLength(3);
    const file = doc.paths['/api/v1/m2/ai/sources/{documentId}/file']?.get;
    expect(Object.keys(file?.responses ?? {})).toEqual(expect.arrayContaining(['200', '303']));
    expect(JSON.stringify(file?.responses['200'])).toContain('application/pdf');
    expect(aiSources.aiM3CopyViewPath('019acb00-0000-7000-9000-000000000009')).toBe(
      '/api/v1/m3/copies/019acb00-0000-7000-9000-000000000009/view',
    );
  });

  it('métadonnées L5/L6 : dates, bibliographie sans PII, fichier', () => {
    const base = {
      id: '019acb00-0000-7000-9000-000000000001',
      type: 'pubmed_abstract',
      origin: { pmid: '90000001' },
      title: 'Synthetic',
      language: 'en',
      licence: 'synthetic',
      url: null,
      sha256: 'a'.repeat(64),
      pageCount: 1,
      extractor: 'text;page-text-v1',
      retrievedAt: '2026-12-04T12:00:00Z',
      createdAt: '2026-12-04T12:00:00Z',
    };
    const bibliographic = {
      authors: ['Fictif AB', 'Exemple C'],
      journal: 'Synth J',
      publishedOn: '2025-03',
      volume: '12',
      issue: '3',
      pages: '101-9',
    };
    const full = {
      ...base,
      revisedOn: null,
      publishedOn: '2025-03',
      bibliographic,
      hasFile: false,
      m3CopyId: null,
    };
    expect(aiSourceDocumentSchema.safeParse(full).success).toBe(true);
    for (const bad of [
      { publishedOn: '2025-3' },
      { revisedOn: '2025-03' },
      { bibliographic: { ...bibliographic, affiliation: 'x' } },
      { bibliographic: { ...bibliographic, authors: [''] } },
    ]) {
      expect(
        aiSourceDocumentSchema.safeParse({ ...full, ...bad }).success,
        JSON.stringify(bad),
      ).toBe(false);
    }
  });

  it('permissions et type d’entité déclarés au manifeste de M2, flag renommé', () => {
    const roles = (code: string) =>
      M2_MANIFEST.permissions.find((p) => p.code === code)?.defaultRoles;
    const review = roles('m2.ai_draft.review') ?? [];
    expect([...(roles(aiSources.AI_SOURCE_READ_PERMISSION) ?? [])].sort()).toEqual(
      [...review, 'qa'].sort(),
    );
    expect(roles(aiSources.AI_SOURCE_INGEST_PERMISSION)).toEqual(['pv_head', 'pv_specialist']);
    expect(M2_MANIFEST.entityTypes.map((e) => e.type)).toContain(aiSources.AI_SOURCE_ENTITY_TYPE);
    expect(aiSources.AI_ASR_DRAFTING_FLAG).toBe('m2.ai.asr_drafting.enabled');
  });
});
