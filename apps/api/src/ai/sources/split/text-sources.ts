/**
 * Découpe des sources textuelles (une seule « page ») : résumés PubMed et avis publics de Santé
 * Canada (IA-01 §5.2). Fonctions pures.
 *
 * - **Résumé PubMed** : texte canonique `titre + "\n\n" + résumé` (le résumé tel que M3 le stocke :
 *   rubriques `LIBELLÉ: texte` jointes par `\n`). Un passage pour le titre, puis un passage par
 *   rubrique d'un résumé structuré (chemin `["Abstract", "<Rubrique>"]`), sinon un par paragraphe.
 * - **Avis public** : texte canonique = paragraphes joints par `"\n\n"` ; un passage par paragraphe.
 *
 * @packageDocumentation
 */
import type { AbstractConfig } from '../config/sources.config.js';
import { trimRange, type PassageDraft } from './passages.js';

/** Source textuelle découpée : texte de la page unique et passages. */
export interface TextSplit {
  pageText: string;
  passages: PassageDraft[];
}

function passage(pageText: string, start: number, end: number, sectionPath: string[]) {
  const [s, e] = trimRange(pageText, start, end);
  if (e <= s) return null;
  return {
    sectionPath,
    pageStart: 1,
    pageEnd: 1,
    charStart: s,
    charEnd: e,
    text: pageText.slice(s, e),
  } satisfies PassageDraft;
}

/** Paragraphes d'un texte : blocs séparés par une ligne vide, sinon par un saut de ligne. */
function paragraphs(text: string, offset: number): { start: number; end: number }[] {
  const sep = /\n[ \t]*\n/.test(text) ? /\n[ \t]*\n+/g : /\n+/g;
  const out: { start: number; end: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(sep)) {
    out.push({ start: offset + last, end: offset + m.index });
    last = m.index + m[0].length;
  }
  out.push({ start: offset + last, end: offset + text.length });
  return out;
}

/** Libellé de rubrique lisible (`CASE PRESENTATION` → `Case presentation`). */
function rubric(label: string): string {
  const l = label.trim();
  return l === l.toUpperCase() ? l.charAt(0) + l.slice(1).toLowerCase() : l;
}

/** Découpe un résumé PubMed (titre et résumé seulement). */
export function splitAbstract(
  input: { title: string; abstract: string | null },
  config: AbstractConfig,
): TextSplit {
  const title = input.title.trim();
  const abstract = (input.abstract ?? '').trim();
  const pageText = abstract ? `${title}\n\n${abstract}` : title;
  const passages: PassageDraft[] = [];
  const t = passage(pageText, 0, title.length, [config.titleLabel]);
  if (t) passages.push(t);
  if (!abstract) return { pageText, passages };
  const base = title.length + 2;
  const labelRe = new RegExp(config.labelPattern, 'u');
  const known = new Set(config.knownLabels.map((l) => l.toLowerCase()));
  const isLabel = (l: string) => known.has(l.trim().toLowerCase()) || /^[^a-z]+$/.test(l);
  const blocks = paragraphs(abstract, base);
  const structured = blocks.some((b) => {
    const m = labelRe.exec(pageText.slice(b.start, b.end));
    return m?.[1] !== undefined && isLabel(m[1]);
  });
  for (const b of blocks) {
    const text = pageText.slice(b.start, b.end);
    const m = structured ? labelRe.exec(text) : null;
    const p =
      m?.[1] !== undefined && isLabel(m[1])
        ? passage(pageText, b.start + m[0].length, b.end, [config.abstractLabel, rubric(m[1])])
        : passage(pageText, b.start, b.end, [config.abstractLabel]);
    if (p) passages.push(p);
  }
  return { pageText, passages };
}

/** Paragraphe d'un avis, avec son libellé de chemin. */
export interface NoticeParagraph {
  label: string;
  text: string;
}

/** Découpe un avis public : un passage par paragraphe (`[type d'avis, libellé]`). */
export function splitNotice(kindLabel: string, paras: readonly NoticeParagraph[]): TextSplit {
  const kept = paras
    .map((p) => ({ label: p.label, text: p.text.trim() }))
    .filter((p) => p.text !== '');
  let pageText = '';
  const passages: PassageDraft[] = [];
  for (const p of kept) {
    if (pageText) pageText += '\n\n';
    const start = pageText.length;
    pageText += p.text;
    // Un champ peut lui-même contenir plusieurs paragraphes.
    for (const b of paragraphs(p.text, start)) {
      const d = passage(pageText, b.start, b.end, [kindLabel, p.label]);
      if (d) passages.push(d);
    }
  }
  return { pageText, passages };
}
