// IA-01 L8 : démonstration locale de l'assistant (jeu d'évaluation synthétique) — passages
// localisés mot pour mot dans leur page, PDF fictif, instantané sans identifiant de cas.
import { describe, expect, it } from 'vitest';
import {
  buildSyntheticPdf,
  demoProduct,
  demoSnapshot,
  locatePassages,
  pageText,
  textPassages,
} from '../src/ai-demo.js';

describe('IA-01 L8 : démonstration de l’assistant (SYNTHÉTIQUE)', () => {
  const product = demoProduct();

  it('REQ-IA-007 REQ-IA-013 chaque passage de la monographie est une sous-chaîne exacte de sa page (page-text-v1)', () => {
    const pages = product.monograph.pages.map(pageText);
    const rows = locatePassages(pages, product.monograph.passages);
    expect(rows).toHaveLength(product.monograph.passages.length);
    for (const r of rows) {
      expect(pages[r.pageStart - 1]!.slice(r.charStart, r.charEnd)).toBe(r.text);
      expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(rows.find((r) => r.sectionPath.includes('Hepatotoxicity'))?.pageStart).toBe(9);
  });

  it('résumés et avis : rubriques « LABEL: texte » découpées, titre d’avis exclu', () => {
    const abs = textPassages(product.articles[0]!.abstract, 'Abstract');
    expect(abs[0]).toMatchObject({ sectionPath: ['Abstract', 'Background'] });
    expect(locatePassages([product.articles[0]!.abstract], abs)).toHaveLength(abs.length);
    const notice = product.notices[0]!;
    const n = textPassages(notice.text, 'Notice', true);
    expect(n.some((p) => p.text === notice.text.split('\n')[0])).toBe(false);
  });

  it('PDF fictif de 10 pages et instantané sans identifiant de cas', () => {
    const pdf = new TextDecoder().decode(buildSyntheticPdf(product.monograph.pages));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain(`/Count ${product.monograph.pages.length}`);
    const snap = demoSnapshot('019acb00-0000-7000-8000-0000000000a1', 'u', product);
    expect(snap.m1CaseIds).toEqual([]);
    expect(snap.intervalCaseCount).toBe(product.snapshot.interval_case_count);
    expect(JSON.stringify(snap)).not.toMatch(/lineListing":\[\{/);
  });
});
