// IA-01 L3 : découpe des résumés PubMed et des avis publics (données synthétiques).
import * as aiSources from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { AI_SOURCES_CONFIG as C } from '../config/sources.config.js';
import { PLAIN_ABSTRACT, STRUCTURED_ABSTRACT } from '../test-support/fixtures.js';
import { splitAbstract, splitNotice, type TextSplit } from './text-sources.js';

function expectExact(s: TextSplit) {
  for (const p of s.passages) {
    expect(aiSources.sliceSourceText([s.pageText], p)).toBe(p.text);
    expect(p.pageStart).toBe(1);
  }
}

describe('IA-01 L3 résumés PubMed', () => {
  it('résumé structuré : un passage par rubrique (libellé hors du passage)', () => {
    const s = splitAbstract(STRUCTURED_ABSTRACT, C.abstract);
    expectExact(s);
    expect(s.pageText).toBe(`${STRUCTURED_ABSTRACT.title}\n\n${STRUCTURED_ABSTRACT.abstract}`);
    expect(s.passages.map((p) => p.sectionPath)).toEqual([
      ['Title'],
      ['Abstract', 'Background'],
      ['Abstract', 'Case presentation'],
      ['Abstract', 'Conclusions'],
    ]);
    expect(s.passages[2]!.text).toBe(
      'A synthetic subject developed elevated transaminases after 3 weeks.',
    );
  });

  it('résumé non structuré : un passage par paragraphe', () => {
    const s = splitAbstract(PLAIN_ABSTRACT, C.abstract);
    expectExact(s);
    expect(s.passages.map((p) => p.sectionPath)).toEqual([['Title'], ['Abstract'], ['Abstract']]);
    expect(s.passages[2]!.text).toBe('No real patient data were used: all values are invented.');
  });

  it('libellé inconnu en casse mixte : pas une rubrique', () => {
    const s = splitAbstract(
      { title: 'T', abstract: 'Note: synthetic remark only.\nSecond synthetic paragraph.' },
      C.abstract,
    );
    expect(s.passages.map((p) => p.sectionPath)).toEqual([['Title'], ['Abstract'], ['Abstract']]);
    expect(s.passages[1]!.text).toBe('Note: synthetic remark only.');
  });

  it('sans résumé : seul le titre', () => {
    const s = splitAbstract({ title: 'Only a synthetic title', abstract: null }, C.abstract);
    expect(s.passages).toHaveLength(1);
    expectExact(s);
  });
});

describe('IA-01 L3 avis publics de Santé Canada', () => {
  it('un passage par paragraphe, champ par champ', () => {
    const s = splitNotice('Recall', [
      { label: 'Title', text: 'Synthetic recall of Velquorastat tablets' },
      { label: 'Product', text: 'Velquorastat 10 mg (fictitious)' },
      { label: 'Issue', text: 'Labelling error (synthetic).\n\nSecond synthetic paragraph.' },
      { label: 'Category', text: '   ' },
    ]);
    expectExact(s);
    expect(s.passages.map((p) => [p.sectionPath, p.text])).toEqual([
      [['Recall', 'Title'], 'Synthetic recall of Velquorastat tablets'],
      [['Recall', 'Product'], 'Velquorastat 10 mg (fictitious)'],
      [['Recall', 'Issue'], 'Labelling error (synthetic).'],
      [['Recall', 'Issue'], 'Second synthetic paragraph.'],
    ]);
  });
});
