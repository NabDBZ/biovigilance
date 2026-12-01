/**
 * Analyseurs des exports bibliographiques importés à la main (lot M3-06 ; spec §11) : RIS, CSV
 * et XML Embase (formats d'export d'embase.com **à confirmer** à la livraison de la licence),
 * XML PubMed (mode dégradé). Sortie : {@link ParsedRecord}. Notices synthétiques en test.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import { parsePubmedXml } from '../connectors/pubmed/parser.js';
import { find, findAll, parseXml, text } from '../connectors/pubmed/xml.js';
import {
  CONFERENCE_TYPES,
  RETRACTION_TYPES,
  yearOf,
  type ParsedRecord,
} from '../connectors/record.js';
import type { ArticleAuthor } from '../store/model.js';

/** Formats d'import. */
export type M3ImportFormat = 'pubmed_xml' | 'ris' | 'csv' | 'embase_xml';

const PUI_RE = /^L?\d{6,12}$/;

function author(raw: string): ArticleAuthor {
  const s = raw.trim();
  if (s.includes(',')) {
    const [last, fore] = s.split(',', 2).map((x) => x.trim());
    return { last: last ?? s, ...(fore ? { fore } : {}) };
  }
  const parts = s.split(/\s+/);
  if (parts.length > 1 && /^[A-Z.]{1,4}$/.test(parts.at(-1) ?? ''))
    return { last: parts.slice(0, -1).join(' '), fore: parts.at(-1) as string };
  return { last: s };
}

function finish(
  r: Omit<ParsedRecord, 'retracted' | 'isConferenceAbstract' | 'raw'> & {
    raw: Record<string, string | string[]>;
  },
): ParsedRecord {
  const types = r.publicationTypes;
  return {
    ...r,
    retracted: types.some((t) => RETRACTION_TYPES.includes(t)) || /^retracted[:\s]/i.test(r.title),
    isConferenceAbstract: types.some((t) => CONFERENCE_TYPES.includes(t)),
    raw: r.raw,
  };
}

/** RIS (`TY  - ` … `ER  - `). */
export function parseRis(input: string): ParsedRecord[] {
  const out: ParsedRecord[] = [];
  let cur: Record<string, string[]> | undefined;
  for (const line of input.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9]) {2}- ?(.*)$/.exec(line);
    if (!m) {
      if (cur && line.trim()) {
        const last = Object.keys(cur).at(-1);
        if (last) (cur[last] as string[]).push(line.trim());
      }
      continue;
    }
    const [, tag, value] = m as unknown as [string, string, string];
    if (tag === 'TY') cur = { TY: [value.trim()] };
    else if (tag === 'ER') {
      if (cur) out.push(fromRis(cur));
      cur = undefined;
    } else if (cur) (cur[tag] ??= []).push(value.trim());
  }
  return out;
}

function fromRis(r: Record<string, string[]>): ParsedRecord {
  const first = (...tags: string[]) => tags.map((t) => r[t]?.[0]).find((v) => v);
  const pui = [...(r.AN ?? []), ...(r.U2 ?? []), ...(r.C5 ?? [])].find((v) => PUI_RE.test(v));
  const pmid = [...(r.C2 ?? []), ...(r.U1 ?? [])].find((v) => /^\d{1,9}$/.test(v));
  const date = first('PY', 'Y1', 'DA');
  const types = [...(r.M3 ?? []), ...(r.PT ?? [])];
  if (r.TY?.[0] === 'CONF' || r.TY?.[0] === 'ABST') types.push('Conference Abstract');
  const doi = first('DO');
  const abs = (r.AB ?? r.N2)?.join(' ');
  const journal = first('JO', 'JF', 'T2');
  const language = first('LA');
  const year = yearOf(date);
  return finish({
    ...(pmid ? { pmid } : {}),
    ...(doi ? { doi } : {}),
    ...(pui ? { embasePui: pui } : {}),
    title: (r.TI ?? r.T1 ?? []).join(' ') || '(sans titre)',
    ...(abs ? { abstract: abs } : {}),
    authors: [...(r.AU ?? []), ...(r.A1 ?? [])].map(author),
    ...(journal ? { journal } : {}),
    ...(year ? { pubYear: year } : {}),
    ...(date ? { pubDate: date } : {}),
    ...(language ? { language } : {}),
    publicationTypes: types,
    raw: { format: 'ris', ...(pui ? { pui } : {}), ...(doi ? { doi } : {}) },
  });
}

/** CSV (RFC 4180, guillemets, séparateur `,` ou `;`). */
export function parseCsvRows(input: string): string[][] {
  const s = input.replace(/^\uFEFF/, '');
  const firstLine = s.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** CSV d'export (colonnes reconnues sans tenir compte de la casse). */
export function parseCsv(input: string): ParsedRecord[] {
  const [header, ...rows] = parseCsvRows(input);
  if (!header) return [];
  const idx = (...names: string[]) =>
    header.findIndex((h) => names.includes(h.trim().toLowerCase()));
  const col = {
    title: idx('title', 'article title', 'titre'),
    authors: idx('author names', 'authors', 'auteurs'),
    year: idx('year', 'publication year', 'année'),
    doi: idx('doi'),
    pui: idx('pui', 'embase accession number', 'accession number'),
    pmid: idx('pmid', 'medline pmid'),
    abstract: idx('abstract', 'résumé'),
    journal: idx('source title', 'source', 'journal'),
    language: idx('language', 'language of article', 'langue'),
    type: idx('publication type', 'document type'),
  };
  if (col.title < 0) throw new BiovigilError('VALIDATION', 'm3.errors.import_missing_title_column');
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  return rows.map((r) => {
    const pui = get(r, col.pui);
    const pmid = get(r, col.pmid);
    const doi = get(r, col.doi);
    const abs = get(r, col.abstract);
    const journal = get(r, col.journal);
    const language = get(r, col.language);
    const year = yearOf(get(r, col.year));
    return finish({
      ...(/^\d{1,9}$/.test(pmid) ? { pmid } : {}),
      ...(doi ? { doi } : {}),
      ...(PUI_RE.test(pui) ? { embasePui: pui } : {}),
      title: get(r, col.title) || '(sans titre)',
      ...(abs ? { abstract: abs } : {}),
      authors: get(r, col.authors)
        .split(/;|\|/)
        .map((a) => a.trim())
        .filter(Boolean)
        .map(author),
      ...(journal ? { journal } : {}),
      ...(year ? { pubYear: year } : {}),
      ...(language ? { language } : {}),
      publicationTypes: get(r, col.type) ? get(r, col.type).split(/;\s*/) : [],
      raw: { format: 'csv', ...(pui ? { pui } : {}) },
    });
  });
}

/** XML Embase (structure d'export **à confirmer** ; `record` → `pui`, `titletext`, `author`…). */
export function parseEmbaseXml(input: string): ParsedRecord[] {
  const root = parseXml(input);
  const records = [...findAll(root, 'records/record'), ...findAll(root, 'embase/record')];
  return records.map((r) => {
    const pui = text(find(r, 'pui'));
    const doi = text(find(r, 'doi'));
    const pmid = text(find(r, 'pmid'));
    const abs = text(find(r, 'abstract'));
    const journal = text(find(r, 'source/title'));
    const lang = text(find(r, 'language'));
    const year = yearOf(text(find(r, 'year')) || text(find(r, 'source/year')));
    return finish({
      ...(pui && PUI_RE.test(pui) ? { embasePui: pui } : {}),
      ...(doi ? { doi } : {}),
      ...(/^\d{1,9}$/.test(pmid) ? { pmid } : {}),
      title: text(find(r, 'titletext')) || text(find(r, 'title')) || '(sans titre)',
      ...(abs ? { abstract: abs } : {}),
      authors: findAll(r, 'authors/author').map((a) => {
        const fore = text(find(a, 'given-name'));
        return { last: text(find(a, 'surname')) || text(a), ...(fore ? { fore } : {}) };
      }),
      ...(journal ? { journal } : {}),
      ...(year ? { pubYear: year } : {}),
      ...(lang ? { language: lang } : {}),
      publicationTypes: findAll(r, 'publication-types/type').map(text),
      raw: { format: 'embase_xml', ...(pui ? { pui } : {}) },
    });
  });
}

/** Analyse un fichier importé selon son format. */
export function parseImport(format: M3ImportFormat, content: string): ParsedRecord[] {
  switch (format) {
    case 'ris':
      return parseRis(content);
    case 'csv':
      return parseCsv(content);
    case 'embase_xml':
      return parseEmbaseXml(content);
    case 'pubmed_xml':
      return parsePubmedXml(content);
  }
}
