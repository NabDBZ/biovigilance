/**
 * MIME minimal pour AS2 (RFC 4130, RFC 2045/2046, RFC 1847) : entités binaires (en-têtes CRLF +
 * corps), analyse des en-têtes et des paramètres, découpe `multipart/*` **à l'octet près** (la
 * première partie d'un `multipart/signed` est signée telle quelle).
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';

const CRLF = Buffer.from('\r\n');

/** Entité MIME (en-têtes en minuscules). */
export interface MimeEntity {
  headers: Record<string, string>;
  body: Buffer;
  /** Octets bruts de l'entité (en-têtes + corps). */
  raw: Buffer;
}

/** Construit une entité MIME : en-têtes (ordre conservé) + ligne vide + corps. */
export function buildEntity(headers: Readonly<Record<string, string>>, body: Uint8Array): Buffer {
  const head = Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}\r\n`)
    .join('');
  return Buffer.concat([Buffer.from(`${head}\r\n`, 'latin1'), Buffer.from(body)]);
}

/** Analyse une entité MIME (en-têtes repliés acceptés). */
export function parseEntity(raw: Uint8Array): MimeEntity {
  const buf = Buffer.from(raw);
  let sep = buf.indexOf('\r\n\r\n');
  let sepLen = 4;
  if (sep < 0) {
    sep = buf.indexOf('\n\n');
    sepLen = 2;
  }
  if (sep < 0) return { headers: {}, body: buf, raw: buf };
  const headerText = buf
    .subarray(0, sep)
    .toString('latin1')
    .replace(/\r?\n[ \t]+/g, ' ');
  const headers: Record<string, string> = {};
  for (const line of headerText.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { headers, body: buf.subarray(sep + sepLen), raw: buf };
}

/** Valeur principale d'un en-tête (`type/sous-type`), en minuscules. */
export function headerValue(header: string | undefined): string {
  return (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

/** Paramètre d'un en-tête (`boundary`, `micalg`, `smime-type`…). */
export function headerParam(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const re = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'i');
  const m = re.exec(header);
  return m ? (m[1] ?? m[2]) : undefined;
}

/** Nouvelle frontière MIME. */
export function newBoundary(prefix = 'biovigil'): string {
  return `----=_${prefix}_${randomBytes(12).toString('hex')}`;
}

/**
 * Découpe le corps d'un `multipart/*` en parties (octets exacts, sans le CRLF qui précède la
 * frontière, RFC 2046 §5.1.1).
 */
export function splitMultipart(body: Uint8Array, boundary: string): Buffer[] {
  const buf = Buffer.from(body);
  const delim = Buffer.from(`--${boundary}`, 'latin1');
  const parts: Buffer[] = [];
  let pos = buf.indexOf(delim);
  if (pos < 0) return parts;
  for (;;) {
    let start = pos + delim.length;
    if (buf.subarray(start, start + 2).toString('latin1') === '--') break; // fin
    // Fin de la ligne de frontière.
    const eol = buf.indexOf(CRLF, start);
    if (eol < 0) break;
    start = eol + 2;
    const next = buf.indexOf(Buffer.concat([CRLF, delim]), start);
    if (next < 0) break;
    parts.push(buf.subarray(start, next));
    pos = next + 2;
  }
  return parts;
}

/** Assemble un `multipart/*` (corps seul). */
export function joinMultipart(parts: readonly Uint8Array[], boundary: string): Buffer {
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`, 'latin1'), Buffer.from(p), CRLF);
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'latin1'));
  return Buffer.concat(chunks);
}

/** Corps décodé selon `Content-Transfer-Encoding` (binaire, 8bit, base64). */
export function decodeBody(entity: MimeEntity): Buffer {
  const cte = (entity.headers['content-transfer-encoding'] ?? 'binary').toLowerCase();
  if (cte === 'base64')
    return Buffer.from(entity.body.toString('latin1').replace(/\s+/g, ''), 'base64');
  return entity.body;
}

/** Base64 en lignes de 76 caractères (RFC 2045). */
export function base64Lines(data: Uint8Array): string {
  return (
    Buffer.from(data)
      .toString('base64')
      .replace(/(.{76})/g, '$1\r\n')
      .replace(/\r\n$/, '') + '\r\n'
  );
}
