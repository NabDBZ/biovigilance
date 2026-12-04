// IA-01 L4 : `DocumentDraftSink` sans base — brouillon absent, injection L5 dans le gabarit
// TPL-M2-ASR-HC et enregistrement par le dépôt (révision optimiste). Données synthétiques.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { JsonValue, RequestContext } from '@biovigil/contracts';
import type { AiInputItem } from '@biovigil/contracts/ai';
import { AiDraftInjectionError, listCitations } from '@biovigil/documents/editor/ai-draft';
import { describe, expect, it } from 'vitest';
import {
  DocumentDraftSink,
  INJECTION_PERMISSIONS,
  assertAiSuggestionsOnly,
  type DocumentSinkDb,
  type DraftDocumentStore,
} from './document-sink.js';
import { aiDraftServiceContext } from './ai-drafting.module.js';
import type { DraftSinkInput } from './ports.js';
import { userCtx } from './test-support/memory.js';

const REQUESTER = '019acb00-0000-7000-9000-0000000a1401';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const id = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const TEXT = 'Elderly patients treated with velquorastat showed transient transaminase elevations.';
const ITEM: AiInputItem = {
  label: 'P1',
  inputType: 'pubmed_abstract',
  passageId: id(0xa1701) as never,
  sourceDocumentId: id(0xa1702) as never,
  sectionPath: ['Abstract'],
  text: TEXT,
  sha256: sha(TEXT),
};

const template = () =>
  (
    JSON.parse(
      readFileSync(
        new URL(
          '../../../../../packages/documents/templates/m2/asr/TPL-M2-ASR-HC.en.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as { content: JsonValue }
  ).content;

function setup(documentId: string | null, status = 'drafting') {
  const saved: { tiptapJson: JsonValue; revision: number }[] = [];
  const contexts: RequestContext[] = [];
  const documents: DraftDocumentStore = {
    getContent: async (ctx) => {
      contexts.push(ctx);
      return { tiptapJson: template(), revision: 4 };
    },
    updateContent: async (ctx, _v, input) => {
      contexts.push(ctx);
      saved.push(input);
      return { revision: input.revision + 1 };
    },
  };
  const db = {
    m2PeriodicReport: { findFirst: async () => ({ documentId, status }) },
    document: { findUnique: async () => ({ currentVersionId: id(0xa1703) }) },
    aiSourceDocument: {
      findMany: async () => [
        {
          id: id(0xa1702),
          type: 'pubmed_abstract',
          title: 'Synthetic cohort',
          pmid: '90000001',
          doi: null,
        },
      ],
    },
  } as unknown as DocumentSinkDb;
  return { sink: new DocumentDraftSink({ db, documents }), saved, contexts };
}

const input = (section = 'asr.6.5'): DraftSinkInput => ({
  runId: id(0xa1704),
  reportId: id(0xa1705),
  sectionId: 'asr.6.5',
  language: 'en',
  output: {
    section,
    nothingToReport: false,
    gaps: [],
    paragraphs: [
      { sentences: [{ text: TEXT, citations: [{ passage: 'P1', quote: TEXT.slice(0, 40) }] }] },
    ],
  } as never,
  passages: [],
  aggregates: [],
  items: [ITEM],
  requestedBy: REQUESTER,
  regeneration: false,
});

describe('DocumentDraftSink', () => {
  it('rapport sans document : INVALID_STATE, rien n’est enregistré', async () => {
    const t = setup(null);
    await expect(t.sink.apply(userCtx([]), input())).rejects.toMatchObject({
      code: 'INVALID_STATE',
      i18nKey: 'm2.errors.ai_document_missing',
    });
    expect(t.saved).toHaveLength(0);
  });

  it('injecte, renumérote, écrit l’annexe 7 et enregistre sur la révision lue', async () => {
    const t = setup(id(0xa1706));
    const r = await t.sink.apply(userCtx([]), input());
    expect(r).toMatchObject({
      applied: true,
      documentVersionId: id(0xa1703),
      revision: 5,
      insertedSuggestions: 1,
      citations: 1,
      bibliographyEntries: 1,
    });
    expect(t.saved[0]?.revision).toBe(4);
    const cites = listCitations(t.saved[0]?.tiptapJson as never);
    expect(cites.map((c) => c.attrs.label)).toEqual(['[1]']);
    expect(JSON.stringify(t.saved[0]?.tiptapJson)).toContain('Synthetic cohort');
  });

  it('sortie d’une autre section : AiDraftInjectionError (section_mismatch)', async () => {
    const t = setup(id(0xa1706));
    const err = await t.sink.apply(userCtx([]), input('asr.1')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiDraftInjectionError);
    expect((err as AiDraftInjectionError).code).toBe('section_mismatch');
    expect(t.saved).toHaveLength(0);
  });

  describe('compte de service : écriture restreinte', () => {
    const service = aiDraftServiceContext('019acb00-0000-7000-9000-0000000a1400');

    it('aucun droit documentaire dans le contexte général du compte de service', () => {
      expect(service.actor.permissions.has('core.document.edit')).toBe(false);
      expect(service.actor.permissions.has('core.document.read')).toBe(false);
    });

    it('contexte restreint : lecture et écriture du document seulement, pour le demandeur', async () => {
      const t = setup(id(0xa1706));
      await t.sink.apply(service, input());
      expect(t.contexts).toHaveLength(2);
      for (const c of t.contexts) {
        expect([...c.actor.permissions].sort()).toEqual([...INJECTION_PERMISSIONS].sort());
        expect(c.actor.onBehalfOf).toBe(REQUESTER);
        expect(c.actor.id).toBe(service.actor.id);
      }
    });

    it.each(['in_review', 'approved', 'scheduled'])(
      'rapport « %s » : écriture refusée, rien n’est lu ni enregistré',
      async (status) => {
        const t = setup(id(0xa1706), status);
        await expect(t.sink.apply(service, input())).rejects.toMatchObject({
          code: 'FORBIDDEN',
          i18nKey: 'm2.errors.ai_injection_forbidden',
          details: { reason: 'report_status' },
        });
        expect(t.contexts).toHaveLength(0);
        expect(t.saved).toHaveLength(0);
      },
    );

    it('REQ-IA-008 toute modification hors suggestions « Assistant IA » est refusée', () => {
      const doc = template() as never as { content: { content?: unknown[] }[] };
      const para = (text: string, marks?: unknown[]) => ({
        type: 'paragraph',
        content: [{ type: 'text', text, ...(marks ? { marks } : {}) }],
      });
      const [head, ...rest] = doc.content;
      const withBlocks = (...blocks: unknown[]) => ({
        type: 'doc',
        content: [head, ...blocks, ...rest],
      });
      const before = withBlocks(para('Human text.'));
      const ai = [{ type: 'insertion', attrs: { id: 'x', author: 'system:ai-assistant' } }];
      // Suggestion IA ajoutée : admise.
      expect(() =>
        assertAiSuggestionsOnly(
          before as never,
          withBlocks(para('Human text.'), para('AI text.', ai)) as never,
        ),
      ).not.toThrow();
      // Texte humain modifié, supprimé, ou suggestion d'un autre auteur : refusés.
      for (const after of [
        withBlocks(para('Changed text.')),
        withBlocks(),
        withBlocks(
          para('Human text.'),
          para('Other text.', [{ type: 'insertion', attrs: { id: 'y', author: 'user:1' } }]),
        ),
      ]) {
        expect(() => assertAiSuggestionsOnly(before as never, after as never)).toThrow(
          expect.objectContaining({ code: 'FORBIDDEN' }),
        );
      }
    });
  });
});
