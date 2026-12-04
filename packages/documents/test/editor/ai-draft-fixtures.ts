// Données synthétiques (produit fictif « Velquorastat ») pour les tests du lot IA-01 L5.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { UUID } from '@biovigil/contracts';
import type { AiInputItem, AiSectionOutput } from '@biovigil/contracts/ai';
import type { JSONContent } from '@tiptap/core';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const u = (s: string) => s as UUID;

export const ARTICLE_A_DOC = u('0193e7a0-0000-7000-8000-00000000000a');
export const ARTICLE_B_DOC = u('0193e7a0-0000-7000-8000-00000000000b');
export const MONOGRAPH_DOC = u('0193e7a0-0000-7000-8000-0000000000c1');

const textA =
  'Two cases of hepatotoxicity were reported in elderly patients treated with velquorastat.';
const textB =
  'Velquorastat exposure increased when co-administered with a strong CYP3A4 inhibitor.';
const textM = 'Velquorastat may cause elevations of hepatic transaminases.';

export const PASSAGES: AiInputItem[] = [
  {
    label: 'P1',
    inputType: 'pubmed_abstract',
    passageId: u('0193e7a0-0000-7000-8000-0000000000a1'),
    sourceDocumentId: ARTICLE_A_DOC,
    sectionPath: ['Abstract', 'Case presentation'],
    text: textA,
    sha256: sha(textA),
  },
  {
    label: 'P2',
    inputType: 'pmc_oa_passage',
    passageId: u('0193e7a0-0000-7000-8000-0000000000b1'),
    sourceDocumentId: ARTICLE_B_DOC,
    sectionPath: ['Results'],
    pageStart: 3,
    pageEnd: 3,
    text: textB,
    sha256: sha(textB),
  },
  {
    label: 'P3',
    inputType: 'monograph_passage',
    passageId: u('0193e7a0-0000-7000-8000-0000000000c2'),
    sourceDocumentId: MONOGRAPH_DOC,
    sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS', 'Hepatotoxicity'],
    pageStart: 9,
    pageEnd: 9,
    text: textM,
    sha256: sha(textM),
  },
  {
    label: 'P4',
    inputType: 'snapshot_aggregate',
    name: 'special_population_case_count',
    value: 2,
    snapshotSha256: sha('snapshot-velquorastat-2027'),
  },
];

/** Sortie validée d'une section (deux paragraphes, citations vers les quatre éléments). */
export function output65(): AiSectionOutput {
  return {
    section: 'asr.6.5',
    nothingToReport: false,
    gaps: [],
    paragraphs: [
      {
        sentences: [
          {
            text: 'Two cases of hepatotoxicity were reported in elderly patients.',
            citations: [{ passage: 'P1', quote: 'Two cases of hepatotoxicity were reported' }],
          },
          {
            text: 'Hepatic transaminase elevations are a labelled risk.',
            citations: [
              { passage: 'P3', quote: 'may cause elevations of hepatic transaminases' },
              { passage: 'P4', quote: 'special_population_case_count: 2' },
            ],
          },
        ],
      },
      {
        sentences: [
          {
            text: 'Exposure increased with a strong CYP3A4 inhibitor.',
            citations: [{ passage: 'P2', quote: 'strong CYP3A4 inhibitor' }],
          },
        ],
      },
    ],
  };
}

/** Gabarit `TPL-M2-ASR-HC` (contenu TipTap). */
export function template(lang: 'fr' | 'en' = 'en'): JSONContent {
  const raw = readFileSync(
    new URL(`../../templates/m2/asr/TPL-M2-ASR-HC.${lang}.json`, import.meta.url),
    'utf8',
  );
  return (JSON.parse(raw) as { content: JSONContent }).content;
}

/** Horloge et identifiants déterministes. */
export function deterministic(prefix = 's') {
  let n = 0;
  return {
    now: () => new Date('2027-02-01T14:00:00.000Z'),
    newId: () => `${prefix}-${++n}`,
  };
}

/** Index du bloc de premier niveau porteur de `sectionId`. */
export const sectionIndex = (doc: JSONContent, id: string) =>
  (doc.content ?? []).findIndex((b) => b.attrs?.['sectionId'] === id);

/** Texte d'un nœud. */
export const textOf = (n: JSONContent): string =>
  (n.text ?? '') + (n.content ?? []).map(textOf).join('');
