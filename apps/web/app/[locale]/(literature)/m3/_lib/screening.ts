/**
 * Logique pure des écrans de tri de M3 : surlignage des termes de la stratégie et des situations
 * particulières de l'annexe REQ-M3-007 (erreurs de médication, surdoses, mésusages, usages hors
 * indication, grossesse, allaitement), raccourcis clavier du tri L1 (`N`, `A`, `C`, `F`).
 *
 * @packageDocumentation
 */

/** Termes de l'annexe REQ-M3-007 surlignés en plus de ceux de la stratégie (FR et EN). */
export const SPECIAL_SITUATION_TERMS: readonly string[] = [
  'medication error',
  'overdose',
  'misuse',
  'abuse',
  'off-label',
  'pregnancy',
  'breastfeeding',
  'lactation',
  'erreur de médication',
  'surdose',
  'mésusage',
  'hors indication',
  'grossesse',
  'allaitement',
];

/** Segment de texte, surligné ou non. */
export interface Segment {
  text: string;
  hit: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Découpe `text` en segments, les occurrences des termes (sans tenir compte de la casse) étant surlignées. */
export function highlight(text: string, terms: readonly string[]): Segment[] {
  const clean = [
    ...new Set(
      terms.map((t) => t.replace(/\[[^\]]*\]|"/g, '').trim()).filter((t) => t.length >= 3),
    ),
  ].sort((a, b) => b.length - a.length);
  if (clean.length === 0 || !text) return [{ text, hit: false }];
  const re = new RegExp(`(${clean.map(escape).join('|')})`, 'giu');
  return text
    .split(re)
    .filter((s) => s !== '')
    .map((s) => ({ text: s, hit: clean.some((t) => t.toLowerCase() === s.toLowerCase()) }));
}

/** Décision L1 associée à un raccourci clavier. */
export type L1Decision =
  | 'not_relevant'
  | 'relevant_aggregate'
  | 'potential_icsr'
  | 'needs_full_text';

const SHORTCUTS: Record<string, L1Decision> = {
  n: 'not_relevant',
  a: 'relevant_aggregate',
  c: 'potential_icsr',
  f: 'needs_full_text',
};

/** Raccourci du tri L1 (`N` non pertinent, `A` agrégé, `C` cas potentiel, `F` texte intégral). */
export function decisionForKey(
  key: string,
  modifiers: { ctrl?: boolean; meta?: boolean; alt?: boolean } = {},
): L1Decision | undefined {
  if (modifiers.ctrl || modifiers.meta || modifiers.alt) return undefined;
  return SHORTCUTS[key.toLowerCase()];
}

/** Catégories obligatoires d'une stratégie (complétude). */
export const MANDATORY_TERM_CATEGORIES = [
  'inn',
  'indexed_term',
  'brand_name',
  'drug_class',
] as const;

/** Complétude des termes : catégories obligatoires manquantes. */
export function missingCategories(categories: readonly string[]): string[] {
  return MANDATORY_TERM_CATEGORIES.filter((c) => !categories.includes(c));
}
