// M3-15 : logique des écrans de tri (surlignage REQ-M3-007, raccourcis, complétude des termes
// REQ-M3-003) et parité des libellés FR/EN de M3.
import { messages } from '@biovigil/i18n';
import { describe, expect, it } from 'vitest';
import {
  SPECIAL_SITUATION_TERMS,
  decisionForKey,
  highlight,
  missingCategories,
} from '../../app/[locale]/(literature)/m3/_lib/screening';

const keys = (o: unknown, prefix = ''): string[] =>
  o && typeof o === 'object'
    ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
    : [prefix.slice(0, -1)];

describe('M3-15 tri : surlignage, raccourcis, complétude', () => {
  it('@REQ-M3-007 surligne les termes de la stratégie et les situations particulières', () => {
    const segs = highlight('Overdose of Oxycodone during pregnancy', [
      '"Oxycodone"[MeSH]',
      ...SPECIAL_SITUATION_TERMS,
    ]);
    expect(segs.filter((s) => s.hit).map((s) => s.text)).toEqual([
      'Overdose',
      'Oxycodone',
      'pregnancy',
    ]);
    expect(highlight('Aucun terme', [])).toEqual([{ text: 'Aucun terme', hit: false }]);
  });

  it('raccourcis N, A, C, F (sans modificateur)', () => {
    expect(['n', 'A', 'c', 'F'].map((k) => decisionForKey(k))).toEqual([
      'not_relevant',
      'relevant_aggregate',
      'potential_icsr',
      'needs_full_text',
    ]);
    expect(decisionForKey('n', { ctrl: true })).toBeUndefined();
    expect(decisionForKey('x')).toBeUndefined();
  });

  it('@REQ-M3-003 catégories obligatoires manquantes', () => {
    expect(missingCategories(['inn', 'brand_name'])).toEqual(['indexed_term', 'drug_class']);
  });

  it('libellés de M3 identiques en FR et en EN', () => {
    expect(keys(messages.en.m3).sort()).toEqual(keys(messages.fr.m3).sort());
  });
});
