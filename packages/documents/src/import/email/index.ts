/**
 * Courriels (lot M0-38) : EML (RFC 5322 / MIME) — en-têtes, corps texte, pièces jointes qui
 * deviennent des **items enfants**. MSG (Outlook) : derrière l'interface {@link MsgParser}
 * (bibliothèque à choisir, **à confirmer**) ; sans analyseur, l'item MSG échoue proprement.
 *
 * @packageDocumentation
 */

/** Courriel analysé. */
export interface ParsedEmail {
  headers: Record<string, string>;
  subject: string;
  from: string;
  date?: string;
  text: string;
  attachments: { filename: string; mime: string; bytes: Uint8Array }[];
}

/** Analyseur de courriels Outlook (`.msg`). */
export interface MsgParser {
  parse(bytes: Uint8Array): Promise<ParsedEmail>;
}

function splitHeaders(raw: string): { headers: Record<string, string>; body: string } {
  const idx = raw.search(/\r?\n\r?\n/);
  const head = idx >= 0 ? raw.slice(0, idx) : raw;
  const body = idx >= 0 ? raw.slice(idx).replace(/^\r?\n\r?\n/, '') : '';
  const headers: Record<string, string> = {};
  let last = '';
  for (const line of head.split(/\r?\n/)) {
    if (/^\s/.test(line) && last) {
      headers[last] = `${headers[last] ?? ''} ${line.trim()}`;
      continue;
    }
    const m = /^([^:]+):\s*(.*)$/.exec(line);
    if (m) {
      last = (m[1] ?? '').toLowerCase();
      headers[last] = m[2] ?? '';
    }
  }
  return { headers, body };
}

function param(value: string | undefined, name: string): string | undefined {
  if (!value) return undefined;
  const m = new RegExp(`${name}\\*?=\\s*"?([^";]+)"?`, 'i').exec(value);
  return m?.[1];
}

function decodeBody(body: string, encoding: string | undefined): Uint8Array {
  const enc = (encoding ?? '').toLowerCase().trim();
  if (enc === 'base64') return new Uint8Array(Buffer.from(body.replace(/\s+/g, ''), 'base64'));
  if (enc === 'quoted-printable') {
    const s = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
    return new Uint8Array(Buffer.from(s, 'latin1'));
  }
  return new Uint8Array(Buffer.from(body, 'utf8'));
}

/** Décode un mot encodé RFC 2047 (`=?utf-8?B?…?=`). */
export function decodeWords(s: string): string {
  return s.replace(
    /=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi,
    (_m, _cs: string, enc: string, text: string) =>
      enc.toUpperCase() === 'B'
        ? Buffer.from(text, 'base64').toString('utf8')
        : Buffer.from(
            text
              .replace(/_/g, ' ')
              .replace(/=([0-9A-F]{2})/gi, (_x, h: string) => String.fromCharCode(parseInt(h, 16))),
            'latin1',
          ).toString('utf8'),
  );
}

/** Analyse un courriel EML (MIME en plusieurs parties, imbrication comprise). */
export function parseEml(bytes: Uint8Array): ParsedEmail {
  const raw = Buffer.from(bytes).toString('utf8');
  const { headers, body } = splitHeaders(raw);
  const out: ParsedEmail = {
    headers,
    subject: decodeWords(headers.subject ?? ''),
    from: decodeWords(headers.from ?? ''),
    ...(headers.date ? { date: headers.date } : {}),
    text: '',
    attachments: [],
  };
  const texts: string[] = [];
  const walk = (h: Record<string, string>, b: string) => {
    const type = h['content-type'] ?? 'text/plain';
    const boundary = param(type, 'boundary');
    if (/^multipart\//i.test(type) && boundary) {
      const parts = b.split(
        new RegExp(`--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?\\r?\\n?`),
      );
      for (const part of parts.slice(1)) {
        if (!part.trim()) continue;
        const sub = splitHeaders(part);
        walk(sub.headers, sub.body);
      }
      return;
    }
    const disposition = h['content-disposition'] ?? '';
    const filename = param(disposition, 'filename') ?? param(type, 'name');
    const data = decodeBody(b, h['content-transfer-encoding']);
    if (filename || /attachment/i.test(disposition)) {
      out.attachments.push({
        filename: decodeWords(filename ?? 'piece-jointe'),
        mime: (type.split(';')[0] ?? 'application/octet-stream').trim().toLowerCase(),
        bytes: data,
      });
    } else if (/^text\/plain/i.test(type)) texts.push(Buffer.from(data).toString('utf8'));
    else if (/^text\/html/i.test(type) && texts.length === 0) {
      texts.push(
        Buffer.from(data)
          .toString('utf8')
          .replace(/<[^>]+>/g, ' '),
      );
    }
  };
  walk(headers, body);
  out.text = texts.join('\n').trim();
  return out;
}
