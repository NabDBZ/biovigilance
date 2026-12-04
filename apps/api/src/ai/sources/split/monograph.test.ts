// IA-01 L3 : extraction PDF (pdf.js) et découpe des monographies fictives par titres de section.
// Données 100 % synthétiques (produit inventé, PDF généré par pdf-lib dans le test).
import * as aiSources from '@biovigil/contracts/ai';
import { beforeAll, describe, expect, it } from 'vitest';
import { AI_SOURCES_CONFIG as C } from '../config/sources.config.js';
import { PdfJsTextExtractor, buildPageText, type PdfPage } from '../extract/pdf-text.js';
import {
  LEGACY_EN_MONOGRAPH,
  NUMBERED_FR_MONOGRAPH,
  TOC_ONLY_MONOGRAPH,
  buildMonographPdf,
  type Block,
} from '../test-support/fixtures.js';
import { splitMonograph, type MonographSplit } from './monograph.js';

const LIMITS = { target: C.targetPassageChars, max: C.maxPassageChars };

async function run(blocks: Block[]): Promise<{ pages: PdfPage[]; split: MonographSplit }> {
  const { pages } = await new PdfJsTextExtractor().extract(await buildMonographPdf(blocks));
  return { pages, split: splitMonograph(pages, C.monograph, LIMITS) };
}

const find = (s: MonographSplit, needle: string) => {
  const p = s.passages.find((x) => x.text.includes(needle));
  if (!p) throw new Error(`passage introuvable : ${needle}`);
  return p;
};

/** Le texte reconstruit à partir des décalages est égal au passage, pour chaque passage. */
function expectExactOffsets(pages: PdfPage[], split: MonographSplit) {
  const texts = pages.map((p) => p.text);
  expect(split.passages.length).toBeGreaterThan(0);
  for (const p of split.passages) {
    expect(aiSources.sliceSourceText(texts, p)).toBe(p.text);
    expect(p.text).toBe(p.text.trim());
    expect(p.pageEnd).toBe(p.pageStart);
  }
}

describe('IA-01 L3 extraction PDF : texte de page (règle page-text-v1)', () => {
  it('concatène les éléments et ajoute "\\n" en fin de ligne ; lignes localisées', () => {
    const { text, lines } = buildPageText([
      { str: 'TITLE', hasEOL: false, fontName: 'b', height: 12 },
      { str: '', hasEOL: true },
      { str: 'Body ', fontName: 'r', height: 10 },
      { str: 'text.', fontName: 'r', height: 10, hasEOL: true },
      { str: 'Mixed', fontName: 'r', height: 10 },
      { str: ' bold', fontName: 'b', height: 10 },
    ]);
    expect(text).toBe('TITLE\nBody text.\nMixed bold');
    expect(lines.map((l) => [text.slice(l.start, l.end), l.font, l.size])).toEqual([
      ['TITLE', 'b', 12],
      ['Body text.', 'r', 10],
      ['Mixed bold', 'mixed', 10],
    ]);
  });

  it('trace la méthode d’extraction (version épinglée de pdfjs-dist)', async () => {
    const out = await new PdfJsTextExtractor().extract(
      await buildMonographPdf([{ kind: 'p', text: 'Synthetic.' }]),
    );
    expect(out.extractor).toMatch(/^pdfjs-dist@6\.5\.438;page-text-v1$/);
    expect(out.pages).toHaveLength(1);
  });
});

describe('IA-01 L3 découpe de la monographie (ancien format, anglais)', () => {
  let pages: PdfPage[];
  let split: MonographSplit;
  beforeAll(async () => ({ pages, split } = await run(LEGACY_EN_MONOGRAPH)));

  it('reconnaît parties, sections et sous-titres, sans repli', () => {
    expect(split.usedTocFallback).toBe(false);
    expect(split.headings.filter((h) => h.level <= 1).map((h) => h.label)).toEqual([
      'TABLE OF CONTENTS',
      'PART I',
      'SUMMARY PRODUCT INFORMATION',
      'INDICATIONS AND CLINICAL USE',
      'CONTRAINDICATIONS',
      'WARNINGS AND PRECAUTIONS',
      'ADVERSE REACTIONS',
      'DRUG INTERACTIONS',
      'OVERDOSAGE',
      'PART II',
      'PHARMACEUTICAL INFORMATION',
    ]);
  });

  it('par défaut, seuls les sous-titres listés et numérotés comptent (« Hepatotoxicity » non listé)', () => {
    const hep = find(split, 'elevated liver enzymes');
    expect(hep.sectionPath).toEqual(['PART I', 'WARNINGS AND PRECAUTIONS', 'General']);
    expect(hep.text).toContain('Hepatotoxicity\nCases of elevated liver enzymes');
    expect(hep.pageStart).toBe(4);
    expect(split.headings.map((h) => h.label)).not.toContain('Hepatotoxicity');
  });

  it('option `styledHeadings.enabled` : sous-titre mis en forme « Hepatotoxicity », p. 4', () => {
    const styled = splitMonograph(
      pages,
      { ...C.monograph, styledHeadings: { ...C.monograph.styledHeadings, enabled: true } },
      LIMITS,
    );
    expectExactOffsets(pages, styled);
    const hep = find(styled, 'elevated liver enzymes');
    expect(hep.sectionPath).toEqual(['PART I', 'WARNINGS AND PRECAUTIONS', 'Hepatotoxicity']);
    expect(hep.text.startsWith('Cases of elevated')).toBe(true);
    expect(hep.pageStart).toBe(4);
  });

  it('chemin de section et page exacts (sous-titres listés)', () => {
    expect(find(split, 'mild renal impairment').sectionPath).toEqual([
      'PART I',
      'WARNINGS AND PRECAUTIONS',
      'Renal',
    ]);
    expect(find(split, 'headache and nausea').sectionPath).toEqual([
      'PART I',
      'ADVERSE REACTIONS',
      'Adverse Drug Reaction Overview',
    ]);
    expect(find(split, 'Proper name').sectionPath).toEqual([
      'PART II',
      'PHARMACEUTICAL INFORMATION',
    ]);
    expect(find(split, 'Pr VELQUORASTAT').sectionPath).toEqual(['FRONT MATTER']);
  });

  it('pages et décalages exacts : le texte reconstruit est égal au passage', () => {
    expectExactOffsets(pages, split);
    const hep = find(split, 'elevated liver enzymes');
    expect(pages[3]!.text.slice(hep.charStart, hep.charEnd)).toBe(hep.text);
  });

  it('exclut titres et pieds de page courants des passages', () => {
    for (const p of split.passages) {
      expect(p.text).not.toMatch(/Page \d+ of \d+/);
      expect(p.text).not.toContain('WARNINGS AND PRECAUTIONS\n');
    }
  });
});

describe('IA-01 L3 découpe de la monographie (format numéroté 1 à 16, français)', () => {
  it('sections numérotées, sous-sections 7.1 et 7.1.1, sous-titre connu', async () => {
    const { pages, split } = await run(NUMBERED_FR_MONOGRAPH);
    expectExactOffsets(pages, split);
    expect(find(split, 'chez l’enfant').sectionPath).toEqual([
      'PARTIE I',
      '1 INDICATIONS',
      '1.1 Enfants',
    ]);
    expect(find(split, 'enzymes hépatiques').sectionPath).toEqual([
      'PARTIE I',
      '7 MISES EN GARDE ET PRÉCAUTIONS',
      'Fonctions hépatique, biliaire et pancréatique',
    ]);
    expect(find(split, 'femme enceinte').sectionPath).toEqual([
      'PARTIE I',
      '7 MISES EN GARDE ET PRÉCAUTIONS',
      '7.1 Populations particulières',
      '7.1.1 Femmes enceintes',
    ]);
    expect(find(split, 'Toxicologie générale').sectionPath).toEqual([
      'PARTIE I',
      '16 TOXICOLOGIE NON CLINIQUE',
    ]);
  });
});

describe('IA-01 L3 repli sur la table des matières', () => {
  it('titres inconnus de la configuration : retrouvés par la table des matières', async () => {
    const { pages, split } = await run(TOC_ONLY_MONOGRAPH);
    expect(split.usedTocFallback).toBe(true);
    expectExactOffsets(pages, split);
    expect(find(split, 'Monitor liver function').sectionPath).toEqual(['SAFETY CONSIDERATIONS']);
    expect(find(split, 'Headache').sectionPath).toEqual(['UNDESIRABLE EFFECTS']);
    expect(find(split, 'Headache').pageStart).toBe(3);
  });

  it('les listes de titres viennent de la configuration, pas de la logique', async () => {
    const { pages } = await new PdfJsTextExtractor().extract(
      await buildMonographPdf(TOC_ONLY_MONOGRAPH),
    );
    const custom = {
      ...C.monograph,
      sections: [...C.monograph.sections, 'SAFETY CONSIDERATIONS', 'UNDESIRABLE EFFECTS'],
      tocFallbackMinSections: 1,
    };
    const split = splitMonograph(pages, custom, LIMITS);
    expect(split.usedTocFallback).toBe(false);
    expect(find(split, 'Monitor liver function').sectionPath).toEqual(['SAFETY CONSIDERATIONS']);
  });
});

describe('IA-01 L3 taille des passages', () => {
  it('coupe un long paragraphe en fin de phrase, décalages toujours exacts', async () => {
    const long = Array.from(
      { length: 40 },
      (_, i) => `Synthetic sentence number ${i + 1} about velquorastat safety.`,
    ).join(' ');
    const { pages } = await new PdfJsTextExtractor().extract(
      await buildMonographPdf([
        { kind: 'h1', text: 'WARNINGS AND PRECAUTIONS' },
        { kind: 'p', text: long },
      ]),
    );
    const split = splitMonograph(pages, C.monograph, { target: 300, max: 600 });
    expectExactOffsets(pages, split);
    const body = split.passages.filter((p) => p.sectionPath[0] === 'WARNINGS AND PRECAUTIONS');
    expect(body.length).toBeGreaterThan(2);
    for (const p of body) expect(p.text.length).toBeLessThanOrEqual(700);
  });
});
