/**
 * Jeu de 20 documents de référence **synthétiques** du rendu DOCX (M0-26, critère de fin).
 * Aucune donnée réelle : produits fictifs, DIN `99xxxxxx`, noms « synthétiques ».
 */
import type { DocxVersionMeta, MergeSnapshot, TiptapNode } from '../../../src/render/docx/index.js';

const text = (value: string, marks?: string[]): TiptapNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (...content: TiptapNode[]): TiptapNode => ({ type: 'paragraph', content });
const h = (level: number, value: string): TiptapNode => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
const li = (...content: TiptapNode[]): TiptapNode => ({ type: 'listItem', content });
const ul = (...items: TiptapNode[]): TiptapNode => ({ type: 'bulletList', content: items });
const ol = (items: TiptapNode[], start?: number): TiptapNode => ({
  type: 'orderedList',
  ...(start ? { attrs: { start } } : {}),
  content: items,
});
const field = (key: string, fallback?: string): TiptapNode => ({
  type: 'mergeField',
  attrs: { key, ...(fallback ? { fallback } : {}) },
});
const cell = (value: string, header = false, attrs?: Record<string, unknown>): TiptapNode => ({
  type: header ? 'tableHeader' : 'tableCell',
  ...(attrs ? { attrs } : {}),
  content: [p(text(value))],
});
const row = (...cells: TiptapNode[]): TiptapNode => ({ type: 'tableRow', content: cells });
const table = (...rows: TiptapNode[]): TiptapNode => ({ type: 'table', content: rows });
const doc = (...content: TiptapNode[]) => ({ type: 'doc', content });

/** Instantané synthétique des champs fusionnés (M0 §10.2). */
export const SNAPSHOT: MergeSnapshot = {
  'org.legal_name': { value: 'Biomed (synthétique)', resolvedAt: '2026-11-28T15:00:00.000Z' },
  'product.brand_name': {
    value: 'SYNTHÉTAMINE (synthétique)',
    resolvedAt: '2026-11-28T15:00:00.000Z',
  },
  'presentation.din': { value: '99000001', resolvedAt: '2026-11-28T15:00:00.000Z' },
  'presentation.strength': { value: '10 mg', resolvedAt: '2026-11-28T15:00:00.000Z' },
  'doc.number': { value: 'BIO-SOP-PV-001', resolvedAt: '2026-11-28T15:00:00.000Z' },
  'sys.today': { value: '2026-11-28', resolvedAt: '2026-11-28T15:00:00.000Z' },
};

export interface ReferenceCase {
  name: string;
  meta: DocxVersionMeta;
  content: ReturnType<typeof doc>;
  mergeSnapshot?: MergeSnapshot;
}

const meta = (over: Partial<DocxVersionMeta> = {}): DocxVersionMeta => ({
  number: 'BIO-SOP-PV-001',
  version: '1.0',
  status: 'signed',
  title: 'Procédure synthétique',
  language: 'fr',
  ...over,
});

/** Les 20 documents de référence. */
export const REFERENCE_CASES: ReferenceCase[] = [
  { name: '01-vide', meta: meta({ status: 'draft' }), content: doc() },
  { name: '02-paragraphe', meta: meta(), content: doc(p(text('Objet de la procédure.'))) },
  {
    name: '03-titres',
    meta: meta(),
    content: doc(h(1, 'Titre 1'), h(2, 'Titre 2'), h(3, 'Titre 3'), p(text('Corps.'))),
  },
  {
    name: '04-marques',
    meta: meta(),
    content: doc(
      p(
        text('gras', ['bold']),
        text(' '),
        text('italique', ['italic']),
        text(' '),
        text('souligné', ['underline']),
        text(' '),
        text('barré', ['strike']),
        text(' '),
        text('code', ['code']),
        text(' '),
        text('gras-italique', ['bold', 'italic']),
      ),
    ),
  },
  {
    name: '05-liste-puces',
    meta: meta(),
    content: doc(ul(li(p(text('Premier'))), li(p(text('Deuxième'))))),
  },
  {
    name: '06-liste-numerotee',
    meta: meta(),
    content: doc(ol([li(p(text('Étape un'))), li(p(text('Étape deux')))])),
  },
  {
    name: '07-listes-imbriquees',
    meta: meta(),
    content: doc(
      ol([
        li(p(text('Parent')), ol([li(p(text('Enfant A'))), li(p(text('Enfant B')))])),
        li(p(text('Parent 2')), ul(li(p(text('Puce imbriquée'))))),
      ]),
    ),
  },
  {
    name: '08-liste-depart-5',
    meta: meta(),
    content: doc(ol([li(p(text('Cinquième'))), li(p(text('Sixième')))], 5)),
  },
  {
    name: '09-tableau',
    meta: meta(),
    content: doc(
      table(
        row(cell('Produit', true), cell('DIN', true)),
        row(cell('SYNTHÉTAMINE'), cell('99000001')),
      ),
    ),
  },
  {
    name: '10-tableau-fusions',
    meta: meta(),
    content: doc(
      table(
        row(cell('En-tête fusionné', true, { colspan: 2 })),
        row(cell('A', false, { rowspan: 2 }), cell('B')),
        row(cell('C')),
      ),
    ),
  },
  {
    name: '11-champs-fusionnes',
    meta: meta({ status: 'in_review' }),
    mergeSnapshot: SNAPSHOT,
    content: doc(
      p(
        text('Produit : '),
        field('product.brand_name'),
        text(' — DIN '),
        field('presentation.din'),
      ),
    ),
  },
  {
    name: '12-champ-brouillon-repli',
    meta: meta({ status: 'draft' }),
    content: doc(p(text('Titulaire : '), field('org.legal_name', 'Titulaire à confirmer'))),
  },
  {
    name: '13-champ-brouillon-repere',
    meta: meta({ status: 'draft' }),
    content: doc(p(text('DIN : '), field('presentation.din'))),
  },
  {
    name: '14-citation-regle',
    meta: meta(),
    content: doc(
      { type: 'blockquote', content: [p(text('Citation de la réglementation (synthétique).'))] },
      { type: 'horizontalRule' },
      p(text('Après la règle.')),
    ),
  },
  {
    name: '15-saut-de-page',
    meta: meta(),
    content: doc(p(text('Page 1')), { type: 'pageBreak' }, p(text('Page 2'))),
  },
  {
    name: '16-retour-ligne-alignement',
    meta: meta(),
    content: doc({
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [text('Ligne 1'), { type: 'hardBreak' }, text('Ligne 2')],
    }),
  },
  {
    name: '17-lien',
    meta: meta(),
    content: doc(
      p({
        type: 'text',
        text: 'Lien synthétique',
        marks: [{ type: 'link', attrs: { href: 'https://exemple.test/procedure' } }],
      }),
    ),
  },
  {
    name: '18-anglais',
    meta: meta({ language: 'en', title: 'Synthetic procedure', status: 'approved' }),
    content: doc(h(1, 'Purpose'), p(text('Synthetic English body.'))),
  },
  {
    name: '19-bloc-code',
    meta: meta(),
    content: doc({ type: 'codeBlock', content: [text('ligne A\nligne B')] }),
  },
  {
    name: '20-sop-complete',
    meta: meta({ status: 'signed', version: '2.0' }),
    mergeSnapshot: SNAPSHOT,
    content: doc(
      h(1, 'Procédure normalisée'),
      p(text('Numéro : '), field('doc.number')),
      h(2, '1. Objet'),
      p(text('Décrire le traitement des cas '), text('synthétiques', ['italic']), text('.')),
      h(2, '2. Responsabilités'),
      ul(li(p(text('Responsable PV'))), li(p(text('Assurance qualité')))),
      h(2, '3. Historique des révisions'),
      table(
        row(cell('Version', true), cell('Date', true), cell('Motif', true)),
        row(cell('1.0'), cell('2026-01-15'), cell('Création')),
        row(cell('2.0'), cell('2026-11-28'), cell('Ajout du suppléant')),
      ),
      p(text('Date d’édition : '), field('sys.today')),
    ),
  },
];
