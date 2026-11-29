/**
 * Analyseur des fichiers d'import de M4 (lot M4-03 ; M4 §11.3) : CSV RFC 4180 (UTF-8 sans BOM,
 * séparateur `,`, en-tête obligatoire, guillemets doublés) et JSON Lines ; validation ligne à
 * ligne par les schémas de colonnes ; codes d'erreur sans PII (numéro de ligne, colonne, code) ;
 * conversion des quantités en mg de substance (décimal exact à 6 décimales).
 *
 * Fonctions pures : aucun accès au référentiel (le contrôle des DIN, des lots, des doublons et des
 * soldes est fait par le pipeline d'import, lot M4-04).
 *
 * @packageDocumentation
 */
import type { M4ImportKind } from '../enums.js';
import { M4_IMPORT_ROW_SCHEMAS, checkM4ImportHeader, type M4ImportRow } from './columns.js';
import { M4_IMPORT_ERROR_CODES, type M4ImportErrorCode } from './manifest.js';

/** Constat de validation d'une ligne (sans valeur : jamais de PII dans un message). */
export interface M4ImportIssue {
  rowNumber: number;
  field: string | null;
  code: M4ImportErrorCode;
  severity: 'blocking' | 'warning';
  message: string;
}

/** Résultat de l'analyse d'un fichier. */
export interface M4ParsedImport<K extends M4ImportKind> {
  rows: { rowNumber: number; data: M4ImportRow<K> }[];
  issues: M4ImportIssue[];
  /** Vrai si au moins une erreur bloquante : le lot est rejeté **en entier**. */
  rejected: boolean;
}

/** Erreur de syntaxe CSV. */
export class M4CsvSyntaxError extends Error {
  constructor(
    message: string,
    readonly rowNumber: number,
  ) {
    super(message);
    this.name = 'M4CsvSyntaxError';
  }
}

/** Analyse un texte CSV RFC 4180 en enregistrements (tableaux de cellules). */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) throw new M4CsvSyntaxError('BOM interdit', 1);
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  let line = 1;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    records.push(row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      if (ch === '\n') line += 1;
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      if (cell.length > 0) throw new M4CsvSyntaxError('guillemet au milieu d’une cellule', line);
      quoted = true;
    } else if (ch === ',') endCell();
    else if (ch === '\r' && text[i + 1] === '\n') {
      endRow();
      line += 1;
      i += 2;
      continue;
    } else if (ch === '\n') {
      endRow();
      line += 1;
    } else cell += ch;
    i += 1;
  }
  if (quoted) throw new M4CsvSyntaxError('guillemet non fermé', line);
  if (cell.length > 0 || row.length > 0) endRow();
  return records;
}

const issue = (
  rowNumber: number,
  field: string | null,
  code: M4ImportErrorCode,
  message: string,
): M4ImportIssue => ({
  rowNumber,
  field,
  code,
  severity: M4_IMPORT_ERROR_CODES[code],
  message,
});

/** Code d'erreur d'un constat Zod (sans la valeur). */
function codeFor(path: string, message: string): M4ImportErrorCode {
  if (message.includes('E_ZERO_QTY')) return 'E_ZERO_QTY';
  if (path === 'din') return 'E_UNKNOWN_DIN';
  return 'E_TYPE_INVALID';
}

function validateRows<K extends M4ImportKind>(
  kind: K,
  raw: { rowNumber: number; data: Record<string, unknown> }[],
  issues: M4ImportIssue[],
): M4ParsedImport<K> {
  const schema = M4_IMPORT_ROW_SCHEMAS[kind];
  const rows: { rowNumber: number; data: M4ImportRow<K> }[] = [];
  for (const r of raw) {
    const parsed = schema.safeParse(r.data);
    if (parsed.success) {
      rows.push({ rowNumber: r.rowNumber, data: parsed.data as M4ImportRow<K> });
      continue;
    }
    for (const e of parsed.error.issues) {
      const field = e.path.join('.') || null;
      issues.push(issue(r.rowNumber, field, codeFor(field ?? '', e.message), e.code));
    }
  }
  return { rows, issues, rejected: issues.some((x) => x.severity === 'blocking') };
}

/** Analyse et valide un fichier CSV d'un type donné. */
export function parseM4ImportCsv<K extends M4ImportKind>(kind: K, text: string): M4ParsedImport<K> {
  const issues: M4ImportIssue[] = [];
  let records: string[][];
  try {
    records = parseCsv(text);
  } catch (e) {
    const row = e instanceof M4CsvSyntaxError ? e.rowNumber : 1;
    return {
      rows: [],
      issues: [issue(row, null, 'E_HEADER_INVALID', 'syntaxe CSV invalide')],
      rejected: true,
    };
  }
  const header = records[0] ?? [];
  const check = checkM4ImportHeader(kind, header);
  if (
    header.length === 0 ||
    check.unknown.length ||
    check.missing.length ||
    check.duplicated.length
  ) {
    for (const f of [...check.unknown, ...check.missing, ...check.duplicated]) {
      issues.push(issue(1, f, 'E_HEADER_INVALID', 'en-tête invalide'));
    }
    if (header.length === 0) issues.push(issue(1, null, 'E_HEADER_INVALID', 'en-tête absent'));
    return { rows: [], issues, rejected: true };
  }
  const raw = records.slice(1).map((cells, i) => {
    if (cells.length !== header.length) {
      issues.push(issue(i + 2, null, 'E_TYPE_INVALID', 'nombre de cellules incorrect'));
    }
    const data: Record<string, unknown> = {};
    header.forEach((h, j) => {
      const v = cells[j];
      if (v !== undefined && v !== '') data[h] = v;
    });
    return { rowNumber: i + 2, data };
  });
  return validateRows(kind, raw, issues);
}

/** Analyse et valide un fichier JSON Lines d'un type donné. */
export function parseM4ImportJsonl<K extends M4ImportKind>(
  kind: K,
  text: string,
): M4ParsedImport<K> {
  const issues: M4ImportIssue[] = [];
  const raw: { rowNumber: number; data: Record<string, unknown> }[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.trim() === '') return;
    try {
      const v = JSON.parse(line) as unknown;
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('objet attendu');
      raw.push({ rowNumber: i + 1, data: v as Record<string, unknown> });
    } catch {
      issues.push(issue(i + 1, null, 'E_TYPE_INVALID', 'ligne JSON invalide'));
    }
  });
  return validateRows(kind, raw, issues);
}

const SCALE = 1_000_000n;

/** Décimal `-?\d+(\.\d{1,6})?` → entier en millionièmes. */
function toMicro(value: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(value.trim());
  if (!m) throw new RangeError(`décimal attendu : ${value}`);
  const micro = BigInt(m[2] as string) * SCALE + BigInt((m[3] ?? '').padEnd(6, '0') || '0');
  return m[1] ? -micro : micro;
}

/** Entier en millionièmes → décimal à 6 décimales. */
function fromMicro(micro: bigint): string {
  const neg = micro < 0n;
  const abs = neg ? -micro : micro;
  return `${neg ? '-' : ''}${abs / SCALE}.${(abs % SCALE).toString().padStart(6, '0')}`;
}

/**
 * Quantité de base en mg : `qty_units × substance_amount_per_unit_mg` (M4 §11.3), calculée en
 * entiers (aucune erreur d'arrondi binaire), arrondie à 6 décimales.
 */
export function m4QtyBaseMg(qtyUnits: number, substanceAmountPerUnitMg: string): string {
  if (!Number.isInteger(qtyUnits)) throw new RangeError('quantité en unités entière attendue');
  return fromMicro(BigInt(qtyUnits) * toMicro(substanceAmountPerUnitMg));
}

/** Somme exacte de décimaux (6 décimales). */
export function m4SumDecimals(values: readonly string[]): string {
  return fromMicro(values.reduce((s, v) => s + toMicro(v), 0n));
}
