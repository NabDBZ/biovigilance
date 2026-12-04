// IA-01 L4 : `DocumentDraftSink` sans base — brouillon absent, injection L5 dans le gabarit
// TPL-M2-ASR-HC et enregistrement par le dépôt (révision optimiste). Données synthétiques.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { JsonValue } from '@biovigil/contracts';
import type { AiInputItem } from '@biovigil/contracts/ai';
import { AiDraftInjectionError, listCitations } from '@biovigil/documents/editor/ai-draft';
import { describe, expect, it } from 'vitest';
import {
  DocumentDraftSink,
  type DocumentSinkDb,
  type DraftDocumentStore,
} from './document-sink.js';
import type { DraftSinkInput } from './ports.js';
import { userCtx } from './test-support/memory.js';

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

function setup(documentId: string | null) {
  const saved: { tiptapJson: JsonValue; revision: number }[] = [];
  const documents: DraftDocumentStore = {
    getContent: async () => ({ tiptapJson: template(), revision: 4 }),
    updateContent: async (_ctx, _v, input) => {
      saved.push(input);
      return { revision: input.revision + 1 };
    },
  };
  const db = {
    m2PeriodicReport: { findFirst: async () => ({ documentId }) },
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
  return { sink: new DocumentDraftSink({ db, documents }), saved };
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
});
