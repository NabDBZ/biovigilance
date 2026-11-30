/**
 * Contenu des exports (lot M1-30) : CIOMS I (TipTap → PDF/A ou DOCX par M0 documents) et liste
 * linéaire (CSV, ou tableau TipTap → PDF/A). Aucune PII : les identifiants sont des numéros de cas,
 * les champs à PII du CIOMS restent masqués (`MSK`) ; fonctions pures.
 *
 * @packageDocumentation
 */
import type { CiomsForm } from '@biovigil/e2b';

/** Nœud TipTap minimal (JSON de l'éditeur de M0). */
export interface TiptapNodeJson {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNodeJson[];
  text?: string;
}

const text = (t: string): TiptapNodeJson[] => (t ? [{ type: 'text', text: t }] : []);
const para = (t: string): TiptapNodeJson => ({ type: 'paragraph', content: text(t) });
const cell = (t: string, header = false): TiptapNodeJson => ({
  type: header ? 'tableHeader' : 'tableCell',
  content: [para(t)],
});
const row = (cells: string[], header = false): TiptapNodeJson => ({
  type: 'tableRow',
  content: cells.map((c) => cell(c, header)),
});
const heading = (level: number, t: string): TiptapNodeJson => ({
  type: 'heading',
  attrs: { level },
  content: text(t),
});

const TITLES = {
  fr: {
    cioms: 'Déclaration d’effet indésirable (CIOMS I)',
    reference: 'Référence du rapport',
    field: 'Champ',
    value: 'Valeur',
    checked: '[x]',
    unchecked: '[ ]',
    listing: 'Liste linéaire des cas',
    period: 'Période',
    columns: ['Cas', 'Jour 0', 'État', 'Grave', 'Prévu', 'Pays', 'Réactions (PT)'],
    yes: 'oui',
    no: 'non',
  },
  en: {
    cioms: 'Adverse reaction report (CIOMS I)',
    reference: 'Report reference',
    field: 'Field',
    value: 'Value',
    checked: '[x]',
    unchecked: '[ ]',
    listing: 'Case line listing',
    period: 'Period',
    columns: ['Case', 'Day 0', 'Status', 'Serious', 'Expected', 'Country', 'Reactions (PT)'],
    yes: 'yes',
    no: 'no',
  },
} as const;

/** Document TipTap du formulaire CIOMS I. */
export function ciomsToTiptap(form: CiomsForm): TiptapNodeJson {
  const w = TITLES[form.lang];
  return {
    type: 'doc',
    content: [
      heading(1, w.cioms),
      para(`${w.reference} : ${form.safetyReportId}`),
      {
        type: 'table',
        content: [
          row([w.field, w.value], true),
          ...form.fields.map((f) =>
            row([
              `${f.id}. ${f.label}`,
              f.checkboxes
                ? f.checkboxes
                    .map((c) => `${c.checked ? w.checked : w.unchecked} ${c.label}`)
                    .join(' ; ')
                : f.value,
            ]),
          ),
        ],
      },
    ],
  };
}

/** Ligne d'une liste linéaire (aucune PII). */
export interface LineListingRow {
  caseNumber: string;
  day0: string;
  status: string;
  serious: boolean;
  expected: boolean;
  country: string;
  ptCodes: number[];
}

/** Marque d'ordre des octets UTF-8 (tableurs). */
const BOM = String.fromCharCode(0xfeff);

const csvCell = (v: string): string => {
  // Neutralise l'injection de formule dans un tableur (=, +, -, @) puis protège les séparateurs.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV d'une liste linéaire (en-têtes localisés, BOM UTF-8 pour les tableurs). */
export function lineListingCsv(rows: readonly LineListingRow[], lang: 'fr' | 'en'): string {
  const w = TITLES[lang];
  const lines = [
    w.columns.map(csvCell).join(','),
    ...rows.map((r) =>
      [
        r.caseNumber,
        r.day0,
        r.status,
        r.serious ? w.yes : w.no,
        r.expected ? w.yes : w.no,
        r.country,
        r.ptCodes.join(' '),
      ]
        .map(csvCell)
        .join(','),
    ),
  ];
  return `${BOM}${lines.join('\r\n')}\r\n`;
}

/** Document TipTap d'une liste linéaire (pour le rendu PDF/A). */
export function lineListingToTiptap(
  rows: readonly LineListingRow[],
  lang: 'fr' | 'en',
  period: { from: string; to: string },
): TiptapNodeJson {
  const w = TITLES[lang];
  return {
    type: 'doc',
    content: [
      heading(1, w.listing),
      para(`${w.period} : ${period.from} — ${period.to}`),
      {
        type: 'table',
        content: [
          row([...w.columns], true),
          ...rows.map((r) =>
            row([
              r.caseNumber,
              r.day0,
              r.status,
              r.serious ? w.yes : w.no,
              r.expected ? w.yes : w.no,
              r.country,
              r.ptCodes.join(' '),
            ]),
          ),
        ],
      },
    ],
  };
}
