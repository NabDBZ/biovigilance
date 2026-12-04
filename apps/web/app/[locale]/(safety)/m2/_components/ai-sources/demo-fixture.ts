/**
 * Données **fictives** de la démonstration de la visionneuse de sources (IA-01 §6, lot L6) :
 * produit imaginaire « Velquorastat », monographie synthétique de 10 pages, résumé PubMed et avis
 * de Santé Canada inventés, agrégat d'instantané. Aucune donnée réelle, aucune PII.
 *
 * Le texte des pages suit la règle `page-text-v1` : pour le PDF fictif généré par
 * `tests/e2e/helpers/synthetic-pdf.ts` (une ligne par opérateur `Tj`), pdf.js reconstruit
 * exactement `lines.join('\n')` (vérifié par l'e2e de la démonstration).
 *
 * @packageDocumentation
 */
import {
  aiSourceDocumentSchema,
  aiSourcePassageDetailSchema,
  type AiSourceDocument,
  type AiSourcePassageDetail,
} from '@biovigil/contracts/ai';
import type { EditorContentJson } from '@biovigil/documents/editor';

const id = (n: number) => `019acb10-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

/** Identifiants de la démonstration. */
export const DEMO_IDS = {
  report: id(0x10),
  monograph: id(0x1),
  hepatotoxicity: id(0x101),
  renal: id(0x102),
  pubmed: id(0x2),
  casePresentation: id(0x201),
  notice: id(0x3),
  noticeBody: id(0x301),
  missingSource: id(0x9),
  missingPassage: id(0x999),
} as const;

const filler = (n: number) => [
  `Page ${n}`,
  'Synthetic filler text for the demonstration monograph.',
  'Velquorastat is a fictitious medicine.',
];

/** Lignes de chaque page de la monographie fictive (PDF généré par l'e2e). */
export const DEMO_MONOGRAPH_LINES: readonly (readonly string[])[] = [
  [
    'VELQUORASTAT',
    'Velquorastat 25 mg tablets (fictitious product)',
    'PRODUCT MONOGRAPH',
    'Synthetic document for demonstration only - not a real medicine.',
  ],
  [
    'TABLE OF CONTENTS',
    'PART I: HEALTH PROFESSIONAL INFORMATION',
    'WARNINGS AND PRECAUTIONS ........ 4, 9',
    'PART II: SCIENTIFIC INFORMATION',
  ],
  filler(3),
  [
    'WARNINGS AND PRECAUTIONS',
    'Renal',
    'Dose adjustment is not required in patients with mild renal impairment.',
    'Use with caution in moderate renal impairment.',
  ],
  filler(5),
  filler(6),
  filler(7),
  filler(8),
  [
    'PART I: HEALTH PROFESSIONAL INFORMATION',
    'WARNINGS AND PRECAUTIONS',
    'Hepatotoxicity',
    'Transient elevations of liver enzymes were reported in synthetic',
    'clinical studies of velquorastat. Monitor liver function tests',
    'before treatment and periodically thereafter.',
    'Hypersensitivity',
    'Discontinue velquorastat if a severe hypersensitivity reaction occurs.',
  ],
  filler(10),
];

/** Texte des pages de la monographie (`page-text-v1`). */
export const DEMO_MONOGRAPH_PAGES = DEMO_MONOGRAPH_LINES.map((lines) => lines.join('\n'));

const PUBMED_TEXT = [
  'Background: Velquorastat is a fictitious lipid-lowering agent used for demonstration.',
  'Case presentation: A synthetic patient developed a transient rise in liver enzymes after four weeks of treatment, which resolved after discontinuation.',
  'Conclusion: Clinicians should monitor liver function during velquorastat therapy.',
].join('\n');

const NOTICE_TEXT = [
  'Velquorastat - information update (synthetic)',
  'Health Canada is informing health professionals that the product monograph of velquorastat was updated to strengthen the warning on hepatotoxicity.',
  'This notice is fictitious and was created for demonstration.',
].join('\n');

/** Empreintes (SHA-256) figées dans les citations du document de démonstration. */
export const DEMO_HASHES = {
  hepatotoxicity: '201940c93d393d21c36b94c0869d1d7ed3e7fd9fcf742f0fd3927a0ecb0c60c6',
  renal: '3926d8639fd4bb90e12ad6dc6f03d6040b454125c9b065bc890b43501d4d0f61',
  /** Empreinte d'une version antérieure du passage « Renal » : la source a changé. */
  renalStale: '113f7e77bafd84c31aefe39e6a1ed6977ac33397ee156b546540c6b3e090f326',
  casePresentation: '69ecde8441aea9dbbb7db7c09b35e645d58c94ab44750c09c839e4563410f280',
  noticeBody: '34df6d5158c3c8a77b358065e14ee181f10b5577af95ba6ce13680448bbd53e8',
  snapshot: '7c44e674ea3dd81a7221a5ab89492b3e12acdf336057785903dac7573b15491a',
  missing: 'fd60c459d03b66a8600f5c72ca868c83ad2708810fa3140b03abb35b3b91d931',
} as const;

const RETRIEVED = '2026-11-30T15:00:00.000Z';

type SourceInput = Omit<
  AiSourceDocument,
  'id' | 'origin' | 'language' | 'licence' | 'sha256' | 'pageCount' | 'retrievedAt' | 'createdAt'
> & {
  id: string;
  origin: Record<string, string>;
  pageCount?: number;
  licence?: string;
};

function sourceDocument(over: SourceInput, hash: (text: string) => string): AiSourceDocument {
  return aiSourceDocumentSchema.parse({
    language: 'en',
    licence: 'synthetic-demo',
    sha256: hash(`document:${over.id}`),
    pageCount: 1,
    retrievedAt: RETRIEVED,
    createdAt: RETRIEVED,
    ...over,
  });
}

interface PassageSpec {
  id: string;
  document: AiSourceDocument;
  pages: readonly string[];
  sectionPath: string[];
  page: number;
  text: string;
}

function detail(spec: PassageSpec, hash: (text: string) => string): AiSourcePassageDetail {
  const pageText = spec.pages[spec.page - 1] ?? '';
  const charStart = pageText.indexOf(spec.text);
  if (charStart < 0) throw new Error(`passage absent de la page ${spec.page}`);
  return aiSourcePassageDetailSchema.parse({
    passage: {
      id: spec.id,
      documentId: spec.document.id,
      ordinal: 0,
      sectionPath: spec.sectionPath,
      pageStart: spec.page,
      pageEnd: spec.page,
      charStart,
      charEnd: charStart + spec.text.length,
      text: spec.text,
      sha256: hash(spec.text),
    },
    document: spec.document,
    pages: [{ pageNumber: spec.page, text: pageText, sha256: hash(pageText) }],
    integrityOk: true,
  });
}

/**
 * Détails des passages servis par l'API simulée (par identifiant de passage). `hash` est un
 * SHA-256 hexadécimal synchrone (Node `createHash` dans les tests).
 */
export function demoPassageDetails(
  hash: (text: string) => string,
): Record<string, AiSourcePassageDetail> {
  const monograph = sourceDocument(
    {
      id: DEMO_IDS.monograph,
      type: 'monograph',
      origin: { documentVersionId: id(0x1001) },
      title: 'Velquorastat 25 mg tablets (rev. 2026-03-18)',
      revisedOn: '2026-03-18',
      url: null,
      extractor: 'pdfjs-dist@6.5.438;page-text-v1',
      pageCount: DEMO_MONOGRAPH_PAGES.length,
      licence: 'internal',
    },
    hash,
  );
  const pubmed = sourceDocument(
    {
      id: DEMO_IDS.pubmed,
      type: 'pubmed_abstract',
      origin: { pmid: '99999901' },
      title: 'Transient hepatic enzyme elevation with velquorastat: a synthetic case report',
      url: 'https://pubmed.ncbi.nlm.nih.gov/99999901/',
      extractor: 'pubmed-abstract;page-text-v1',
      licence: 'pubmed-abstract',
    },
    hash,
  );
  const notice = sourceDocument(
    {
      id: DEMO_IDS.notice,
      type: 'hc_public_notice',
      origin: { m5NoticeRef: 'recall:SYNTH-0001' },
      title: 'Velquorastat - information update (synthetic)',
      url: 'https://example.org/velquorastat-information-update',
      extractor: 'hc-notice;page-text-v1',
      licence: 'open-government-licence-canada',
    },
    hash,
  );
  const specs: PassageSpec[] = [
    {
      id: DEMO_IDS.hepatotoxicity,
      document: monograph,
      pages: DEMO_MONOGRAPH_PAGES,
      sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS', 'Hepatotoxicity'],
      page: 9,
      text: (DEMO_MONOGRAPH_LINES[8] ?? []).slice(3, 6).join('\n'),
    },
    {
      id: DEMO_IDS.renal,
      document: monograph,
      pages: DEMO_MONOGRAPH_PAGES,
      sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS', 'Renal'],
      page: 4,
      text: DEMO_MONOGRAPH_LINES[3]?.[2] ?? '',
    },
    {
      id: DEMO_IDS.casePresentation,
      document: pubmed,
      pages: [PUBMED_TEXT],
      sectionPath: ['Abstract', 'Case presentation'],
      page: 1,
      text: 'A synthetic patient developed a transient rise in liver enzymes after four weeks of treatment, which resolved after discontinuation.',
    },
    {
      id: DEMO_IDS.noticeBody,
      document: notice,
      pages: [NOTICE_TEXT],
      sectionPath: ['Information update'],
      page: 1,
      text: 'Health Canada is informing health professionals that the product monograph of velquorastat was updated to strengthen the warning on hepatotoxicity.',
    },
  ];
  return Object.fromEntries(specs.map((s) => [s.id, detail(s, hash)]));
}

type CitationMark = {
  type: 'citation';
  attrs: {
    passageId: string | null;
    sourceDocumentId: string | null;
    sourceType: AiSourceDocument['type'];
    quote: string;
    sha256: string;
    label: string;
  };
};

const cite = (label: string, attrs: Omit<CitationMark['attrs'], 'label'>): EditorContentJson => ({
  type: 'text',
  text: label,
  marks: [{ type: 'citation', attrs: { ...attrs, label } } satisfies CitationMark],
});

const text = (value: string): EditorContentJson => ({ type: 'text', text: value });
const paragraph = (...content: EditorContentJson[]): EditorContentJson => ({
  type: 'paragraph',
  content,
});

/** Extrait de brouillon de RSA fictif, avec des appels de citation de chaque type. */
export const DEMO_DOCUMENT: EditorContentJson = {
  type: 'doc',
  content: [
    paragraph(
      text('Hepatic events are described in the product monograph '),
      cite('[PM §Hepatotoxicity]', {
        passageId: DEMO_IDS.hepatotoxicity,
        sourceDocumentId: DEMO_IDS.monograph,
        sourceType: 'monograph',
        quote: 'Monitor liver function tests before treatment and periodically thereafter.',
        sha256: DEMO_HASHES.hepatotoxicity,
      }),
      text('.'),
    ),
    paragraph(
      text('A published case report described a transient rise in liver enzymes '),
      cite('[1]', {
        passageId: DEMO_IDS.casePresentation,
        sourceDocumentId: DEMO_IDS.pubmed,
        sourceType: 'pubmed_abstract',
        quote: 'transient rise in liver enzymes',
        sha256: DEMO_HASHES.casePresentation,
      }),
      text('.'),
    ),
    paragraph(
      text('Health Canada published an information update during the reporting period '),
      cite('[HC]', {
        passageId: DEMO_IDS.noticeBody,
        sourceDocumentId: DEMO_IDS.notice,
        sourceType: 'hc_public_notice',
        quote: 'updated to strengthen the warning on hepatotoxicity',
        sha256: DEMO_HASHES.noticeBody,
      }),
      text('.'),
    ),
    paragraph(
      text('Cases received during the reporting interval: 12 '),
      cite('[Data]', {
        passageId: null,
        sourceDocumentId: null,
        sourceType: 'snapshot_aggregate',
        quote: 'interval_case_count: 12',
        sha256: DEMO_HASHES.snapshot,
      }),
      text('.'),
    ),
    paragraph(
      text('No dose adjustment is needed in mild renal impairment '),
      cite('[PM §Renal]', {
        passageId: DEMO_IDS.renal,
        sourceDocumentId: DEMO_IDS.monograph,
        sourceType: 'monograph',
        quote: 'Dose adjustment is not required in patients with mild renal impairment',
        sha256: DEMO_HASHES.renalStale,
      }),
      text(' and the monograph warns about liver function '),
      cite('[PM §Hepatotoxicity]', {
        passageId: DEMO_IDS.hepatotoxicity,
        sourceDocumentId: DEMO_IDS.monograph,
        sourceType: 'monograph',
        quote: 'Monitor liver function tests before treatment and periodically thereafter.',
        sha256: DEMO_HASHES.hepatotoxicity,
      }),
      text('.'),
    ),
    paragraph(
      text('A reference that was withdrawn from the source register '),
      cite('[2]', {
        passageId: DEMO_IDS.missingPassage,
        sourceDocumentId: DEMO_IDS.missingSource,
        sourceType: 'pubmed_abstract',
        quote: 'withdrawn',
        sha256: DEMO_HASHES.missing,
      }),
      text('.'),
    ),
  ],
};
