/**
 * Lecteurs de formats des sources de M5, sans dépendance externe : ZIP (entrées stockées ou
 * compressées « deflate »), CSV (virgules et guillemets, RFC 4180), XLSX (1re feuille, chaînes
 * partagées), flux RSS et Atom, texte HTML principal. Toute structure inattendue lève
 * `ConnectorError('format_changed' | 'parse_error')` : l'exécution échoue sans chargement partiel.
 *
 * `writeZip` (entrées stockées) sert aux jeux figés des tests.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { ConnectorError } from './types.js';

const td = new TextDecoder();

/** Contenu d'une archive ZIP (nom → octets). */
export function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ConnectorError('parse_error', 'archive ZIP invalide');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50)
      throw new ConnectorError('parse_error', 'ZIP : répertoire');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString('utf8');
    const lName = buf.readUInt16LE(local + 26);
    const lExtra = buf.readUInt16LE(local + 28);
    const start = local + 30 + lName + lExtra;
    const data = buf.subarray(start, start + csize);
    if (method === 0) out.set(name, new Uint8Array(data));
    else if (method === 8) out.set(name, new Uint8Array(inflateRawSync(data)));
    else throw new ConnectorError('parse_error', `ZIP : méthode ${method} non prise en charge`);
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

let crcTable: number[] | undefined;
function crc32(data: Uint8Array): number {
  crcTable ??= Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const b of data) c = (crcTable[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Archive ZIP à entrées stockées (jeux figés). */
export function writeZip(entries: Record<string, string | Uint8Array>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let off = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(
      typeof content === 'string' ? new TextEncoder().encode(content) : content,
    );
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(data.length, 18);
    l.writeUInt32LE(data.length, 22);
    l.writeUInt16LE(nameBuf.length, 26);
    locals.push(l, nameBuf, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt32LE(off, 42);
    centrals.push(c, nameBuf);
    off += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(Object.keys(entries).length, 8);
  e.writeUInt16LE(Object.keys(entries).length, 10);
  e.writeUInt32LE(cd.length, 12);
  e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, e]));
}

/** Lignes CSV (virgules, guillemets doublés, fins de ligne CRLF ou LF). */
export function parseCsv(text: string, sep = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

/** Lignes CSV en objets selon des colonnes nommées (fichier sans en-tête). */
export function csvRecords(
  text: string,
  columns: readonly string[],
  what: string,
): Record<string, string>[] {
  return parseCsv(text).map((r, i) => {
    if (r.length < columns.length) {
      throw new ConnectorError('format_changed', `${what} : ligne ${i + 1}, ${r.length} colonnes`);
    }
    return Object.fromEntries(columns.map((c, k) => [c, (r[k] ?? '').trim()]));
  });
}

/** Lignes CSV en objets selon la 1re ligne (en-têtes) ; colonnes exigées contrôlées. */
export function csvWithHeader(
  text: string,
  required: readonly string[],
  what: string,
  sep = ',',
): Record<string, string>[] {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''), sep);
  const cols = (head ?? []).map((h) => h.trim());
  for (const r of required) {
    if (!cols.includes(r))
      throw new ConnectorError('format_changed', `${what} : colonne absente ${r}`);
  }
  return rows.map((r) => Object.fromEntries(cols.map((c, k) => [c, (r[k] ?? '').trim()])));
}

const xmlUnescape = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');

/** 1re feuille d'un classeur XLSX (lignes de cellules texte). */
export function readXlsxRows(bytes: Uint8Array): string[][] {
  const zip = readZip(bytes);
  const shared: string[] = [];
  const ss = zip.get('xl/sharedStrings.xml');
  if (ss) {
    for (const m of td.decode(ss).matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push(
        xmlUnescape(
          [...(m[1] ?? '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''),
        ),
      );
    }
  }
  const sheetName = [...zip.keys()]
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort()[0];
  if (!sheetName) throw new ConnectorError('format_changed', 'XLSX : aucune feuille');
  const sheet = td.decode(zip.get(sheetName) as Uint8Array);
  const rows: string[][] = [];
  for (const r of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of (r[1] ?? '').matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? '';
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? '';
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
      const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1];
      const value = /t="s"/.test(attrs)
        ? (shared[Number(v)] ?? '')
        : xmlUnescape(inline ?? v ?? '');
      cells[(col || cells.length + 1) - 1] = value.trim();
    }
    rows.push(Array.from(cells, (x) => x ?? ''));
  }
  return rows;
}

/** Classeur XLSX minimal (1 feuille, chaînes en ligne) pour les jeux figés. */
export function writeXlsx(rows: string[][]): Uint8Array {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const col = (i: number) => String.fromCharCode(65 + i);
  const body = rows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((v, ci) => `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)
          .join('')}</row>`,
    )
    .join('');
  return writeZip({
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet><sheetData>${body}</sheetData></worksheet>`,
  });
}

/** Élément d'un flux RSS ou Atom. */
export interface FeedEntry {
  title: string;
  link: string;
  id: string;
  published: string | null;
}

const tag = (xml: string, name: string) =>
  new RegExp(`<${name}(?:\\s[^>]*)?>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`)
    .exec(xml)?.[1]
    ?.trim() ?? null;

/** Éléments d'un flux RSS 2.0 ou Atom 1.0. */
export function parseFeed(xml: string): FeedEntry[] {
  if (!/<(rss|feed)[\s>]/.test(xml))
    throw new ConnectorError('format_changed', 'flux RSS/Atom attendu');
  const out: FeedEntry[] = [];
  for (const m of xml.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/\1>/g)) {
    const body = m[2] ?? '';
    const link = tag(body, 'link') || (/<link[^>]*href="([^"]+)"/.exec(body)?.[1] ?? '');
    const title = xmlUnescape(tag(body, 'title') ?? '');
    if (!title || !link) continue;
    out.push({
      title,
      link: xmlUnescape(link),
      id: tag(body, 'guid') ?? tag(body, 'id') ?? link,
      published: tag(body, 'pubDate') ?? tag(body, 'published') ?? tag(body, 'updated'),
    });
  }
  return out;
}

/** Texte du contenu principal d'une page (`<main>`, sinon `<body>`), sans menus ni scripts. */
export function mainText(html: string): string {
  const main =
    /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? /<body[\s\S]*?<\/body>/i.exec(html)?.[0] ?? html;
  return xmlUnescape(
    main
      .replace(/<(script|style|nav|header|footer)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Métadonnée `dcterms.modified` d'une page Canada.ca. */
export function dctermsModified(html: string): string | null {
  return (
    /<meta[^>]+name="dcterms\.modified"[^>]+content="([^"]+)"/i.exec(html)?.[1] ??
    /<meta[^>]+content="([^"]+)"[^>]+name="dcterms\.modified"/i.exec(html)?.[1] ??
    null
  );
}

/** Lignes des tableaux HTML (cellules texte). */
export function htmlTables(html: string): string[][][] {
  return [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((t) =>
    [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) =>
      [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
        xmlUnescape((c[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '))
          .replace(/\s+/g, ' ')
          .trim(),
      ),
    ),
  );
}

/** Empreinte courte d'un texte. */
export function textHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Date ISO (AAAA-MM-JJ) d'une chaîne de date usuelle, ou `null`. */
export function isoDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
