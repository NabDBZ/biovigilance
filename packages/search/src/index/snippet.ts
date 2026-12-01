/**
 * Extraits surlignés (`ts_headline`) rendus sûrs : PostgreSQL encadre les termes par des
 * sentinelles de contrôle ; le texte est échappé (HTML) puis les sentinelles deviennent
 * `<b>`/`</b>`. Un extrait ne contient donc que du texte échappé et des balises `<b>`.
 *
 * @packageDocumentation
 */

/** Sentinelle d'ouverture passée à `ts_headline` (`StartSel`). */
export const START_SEL = '\u0002';
/** Sentinelle de fermeture passée à `ts_headline` (`StopSel`). */
export const STOP_SEL = '\u0003';

/** Options de `ts_headline` (fragments courts, sentinelles). */
export const HEADLINE_OPTIONS = `StartSel=${START_SEL}, StopSel=${STOP_SEL}, MaxWords=30, MinWords=12, MaxFragments=2, FragmentDelimiter=" … "`;

/** Caractère de contrôle (hors tabulation, saut de ligne et retour chariot). */
function isControl(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d;
}

/** Échappe le HTML. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Extrait sûr : texte échappé, termes en `<b>…</b>`, caractères de contrôle retirés. */
export function safeSnippet(raw: string): string {
  const escaped = escapeHtml(raw);
  let open = false;
  let out = '';
  for (const ch of escaped) {
    if (ch === START_SEL) {
      if (!open) out += '<b>';
      open = true;
    } else if (ch === STOP_SEL) {
      if (open) out += '</b>';
      open = false;
    } else if (isControl(ch)) {
      continue;
    } else {
      out += ch;
    }
  }
  return open ? `${out}</b>` : out;
}

/** Découpe un extrait en segments (rendu sans `innerHTML`). */
export function snippetSegments(snippet: string): { text: string; mark: boolean }[] {
  const out: { text: string; mark: boolean }[] = [];
  const re = /<b>(.*?)<\/b>/g;
  let last = 0;
  for (const m of snippet.matchAll(re)) {
    if (m.index > last) out.push({ text: unescapeHtml(snippet.slice(last, m.index)), mark: false });
    out.push({ text: unescapeHtml(m[1] ?? ''), mark: true });
    last = m.index + m[0].length;
  }
  if (last < snippet.length) out.push({ text: unescapeHtml(snippet.slice(last)), mark: false });
  return out;
}

/** Inverse de {@link escapeHtml}. */
export function unescapeHtml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
