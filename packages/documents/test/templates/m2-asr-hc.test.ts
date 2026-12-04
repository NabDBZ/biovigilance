// IA-01 lot L1 : gabarit `TPL-M2-ASR-HC` (RSA au format Santé Canada de Biomed, IA-01 §2) en FR et
// en EN : structure exacte (en-tête, page de titre, sections 1 à 9, 6.1 à 6.7, 7.1, revue,
// annexes 1 à 7), identifiants de section stables conservés par l'éditeur, rendu DOCX.
import { readFileSync } from 'node:fs';
import { ASR_HC_SECTION_IDS } from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { getEditorSchema, validateEditorContent } from '../../src/editor/core/index.js';
import { renderDocx } from '../../src/render/docx/index.js';

interface Node {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
}

const load = (lang: 'fr' | 'en') =>
  JSON.parse(
    readFileSync(
      new URL(`../../templates/m2/asr/TPL-M2-ASR-HC.${lang}.json`, import.meta.url),
      'utf8',
    ),
  ) as { code: string; language: string; content: Node };

const walk = (n: Node, f: (n: Node) => void): void => {
  f(n);
  for (const c of n.content ?? []) walk(c, f);
};
const sectionIds = (doc: Node) => {
  const ids: string[] = [];
  walk(doc, (n) => {
    if (typeof n.attrs?.['sectionId'] === 'string') ids.push(n.attrs['sectionId']);
  });
  return ids;
};
const mergeKeys = (doc: Node) => {
  const keys: string[] = [];
  walk(doc, (n) => {
    if (n.type === 'mergeField') keys.push(String(n.attrs?.['key']));
  });
  return keys;
};
const text = (n: Node): string => (n.text ?? '') + (n.content ?? []).map(text).join('');
const headings = (doc: Node) =>
  (doc.content ?? []).filter((n) => n.type === 'heading').map((n) => text(n));

describe('gabarit TPL-M2-ASR-HC (IA-01 §2)', () => {
  it('REQ-M2-008 : FR et EN valides pour l’éditeur, marqués « à remplacer par le formulaire officiel »', () => {
    for (const lang of ['fr', 'en'] as const) {
      const t = load(lang);
      expect(t.code).toBe('TPL-M2-ASR-HC');
      expect(t.language).toBe(lang);
      expect(validateEditorContent(t.content), lang).toEqual({ ok: true });
      expect(text(t.content)).toMatch(
        lang === 'fr' ? /À remplacer par le formulaire/ : /To be replaced/,
      );
    }
  });

  it('chaque section porte un identifiant stable, dans l’ordre des contrats, identique en FR et en EN', () => {
    const fr = load('fr').content;
    const en = load('en').content;
    expect(sectionIds(en)).toEqual([...ASR_HC_SECTION_IDS]);
    expect(sectionIds(fr)).toEqual([...ASR_HC_SECTION_IDS]);
    // Mêmes champs fusionnés dans les deux langues.
    expect(mergeKeys(fr)).toEqual(mergeKeys(en));
  });

  it('titres de section du §2 (EN) et leur traduction (FR)', () => {
    const en = headings(load('en').content);
    expect(en).toEqual([
      'Annual Summary Report',
      '1. Introduction & Executive Summary',
      '2. Update on Regulatory or MAH Actions Taken for Safety Reasons',
      '3. Changes to the MAH’s Product Safety Information',
      '4. Patient Exposure',
      '5. Presentation of Individual Case Histories',
      '6. Other Information',
      '6.1 Lack of Efficacy',
      '6.2 Drug Interactions',
      '6.3 Overdose',
      '6.4 Abuse, Misuse and Off-label Use',
      '6.5 Special Populations',
      '6.6 Pregnancy and Lactation',
      '6.7 Long-term Use',
      '7. Overall Safety Information',
      '7.1 Comparative Analysis of Reporting Rates',
      '8. Critical Analysis & Signal Detection',
      '9. Conclusions',
      'Report Review',
      'Appendix 1 – Safety Advisories Posted by Health Canada',
      'Appendix 2 – Product Monograph',
      'Appendix 3 – Presentation of Individual Case Histories',
      'Appendix 4 – Line Listing',
      'Appendix 5 – Summary Tabulation',
      'Appendix 6 – Reports Retrieved from Canada Vigilance',
      'Appendix 7 – Bibliography',
    ]);
    const fr = headings(load('fr').content);
    expect(fr).toHaveLength(en.length);
    expect(fr[0]).toBe('Rapport de synthèse annuel');
    expect(fr).toContain('6.6 Grossesse et allaitement');
    expect(fr).toContain('Revue du rapport');
    expect(fr.at(-1)).toBe('Annexe 7 – Bibliographie');
  });

  it('en-tête et page de titre en champs fusionnés ; section 2 : liste à puces de 7 énoncés', () => {
    for (const lang of ['fr', 'en'] as const) {
      const doc = load(lang).content;
      const header = doc.content?.[0];
      expect(header?.attrs?.['sectionId']).toBe('asr.header');
      expect(mergeKeys(header!)).toEqual([
        'company.logo',
        'company.name',
        'company.address',
        'product.name',
        'product.strengths',
        'report.period',
      ]);
      const keys = mergeKeys(doc);
      for (const k of [
        'product.first_market_date',
        'report.number',
        'narrative.asr.6.5',
        'snapshot.line_listing',
        'bibliography',
      ]) {
        expect(keys, `${lang} ${k}`).toContain(k);
      }
      const lists = (doc.content ?? []).filter((n) => n.type === 'bulletList');
      expect(lists).toHaveLength(1);
      expect(lists[0]!.content).toHaveLength(7);
      if (lang === 'en') {
        // Texte exact du RSA modèle (section 2), précédé de la phrase narrative MedEffect (IA).
        expect(lists[0]!.content!.map(text)).toEqual([
          'No marketing authorization has been withdrawn, revoked, or suspended for safety reasons',
          'No marketing authorization renewal has been rejected for safety reasons',
          'No restrictions have been placed on distribution for safety reasons',
          'No dosage modifications have been made for safety reasons',
          'No changes in target population or indications have been made for safety reasons',
          'No formulation changes have been made for safety reasons',
          'No urgent restrictions have been made for safety reasons',
        ]);
        const i = (doc.content ?? []).indexOf(lists[0]!);
        expect(text(doc.content![i - 1]!)).toBe(
          'The following statements are correct for  for the review period:',
        );
        expect(mergeKeys(doc.content![i - 1]!)).toEqual(['product.name']);
        expect(mergeKeys(doc.content![i - 2]!)).toEqual(['narrative.asr.2']);
      }
      // La revue du rapport n'est jamais rédigée : signatures électroniques seulement.
      expect(keys.filter((k) => k.startsWith('signature.'))).toEqual([
        'signature.authored',
        'signature.reviewed',
        'signature.approved',
      ]);
    }
  });

  it('l’éditeur conserve `sectionId` (aller-retour du schéma) ; rendu DOCX en FR et en EN', async () => {
    for (const lang of ['fr', 'en'] as const) {
      const t = load(lang);
      const round = getEditorSchema().nodeFromJSON(t.content).toJSON() as Node;
      expect(sectionIds(round)).toEqual([...ASR_HC_SECTION_IDS]);
      const out = await renderDocx({
        content: t.content as never,
        meta: {
          number: 'BIO-TPL-0001',
          version: '0.1',
          status: 'draft',
          title: 'TPL-M2-ASR-HC',
          language: lang,
        },
      });
      expect(out.bytes.length).toBeGreaterThan(1000);
    }
  });
});
