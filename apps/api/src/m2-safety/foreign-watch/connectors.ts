/**
 * Connecteurs de veille des autorités étrangères (lot M2-15 ; M2 §3.5 étape 1, §11) :
 *
 * - `rss` : flux RSS 2.0 ou Atom 1.0 (éléments `item` ou `entry` : titre, lien, date) ;
 * - `api` : flux JSON (format JSON Feed 1.1 : `items[].title`, `url`, `date_published`) ;
 * - `email_alert` et `manual_web_review` : aucun connecteur, revue manuelle avec preuve.
 *
 * Les URL de chaque autorité sont **à confirmer** (`docs/specs/m2-foreign-sources.md`) : aucune
 * n'est amorcée. Les éléments ne portent aucune donnée personnelle (titres et liens publics).
 *
 * @packageDocumentation
 */

/** Élément publié par une autorité. */
export interface WatchFeedItem {
  title: string;
  url?: string;
  publishedAt?: string;
  summary?: string;
}

/** `fetch` minimal (texte). */
export type TextFetch = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Connecteur d'une méthode de veille. */
export interface WatchConnector {
  fetchItems(url: string): Promise<WatchFeedItem[]>;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Décode les entités XML et les sections CDATA, retire les balises. */
export function xmlText(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e.startsWith('#x')) return String.fromCodePoint(Number.parseInt(e.slice(2), 16));
      if (e.startsWith('#')) return String.fromCodePoint(Number.parseInt(e.slice(1), 10));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m?.[1] !== undefined ? xmlText(m[1]) : undefined;
}

function isoDate(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** Analyse un flux RSS 2.0 ou Atom 1.0. */
export function parseFeed(xml: string): WatchFeedItem[] {
  const out: WatchFeedItem[] = [];
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];
  for (const b of blocks) {
    const title = tag(b, 'title');
    if (!title) continue;
    const atomLink = /<link\b[^>]*href="([^"]+)"[^>]*\/?>/i.exec(b)?.[1];
    const url = tag(b, 'link') || atomLink;
    const publishedAt = isoDate(
      tag(b, 'pubDate') ?? tag(b, 'updated') ?? tag(b, 'published') ?? tag(b, 'dc:date'),
    );
    const summary = tag(b, 'description') ?? tag(b, 'summary');
    out.push({
      title,
      ...(url ? { url: xmlText(url) } : {}),
      ...(publishedAt ? { publishedAt } : {}),
      ...(summary ? { summary } : {}),
    });
  }
  return out;
}

/** Analyse un flux JSON Feed 1.1. */
export function parseJsonFeed(body: unknown): WatchFeedItem[] {
  const items = (body as { items?: unknown[] } | null)?.items;
  if (!Array.isArray(items)) throw new Error('json_feed_invalid');
  const out: WatchFeedItem[] = [];
  for (const raw of items) {
    const i = raw as Record<string, unknown>;
    const title = typeof i['title'] === 'string' ? i['title'].trim() : '';
    if (!title) continue;
    const publishedAt = isoDate(i['date_published'] as string | undefined);
    out.push({
      title,
      ...(typeof i['url'] === 'string' ? { url: i['url'] } : {}),
      ...(publishedAt ? { publishedAt } : {}),
      ...(typeof i['summary'] === 'string' ? { summary: i['summary'] } : {}),
    });
  }
  return out;
}

/** Connecteur HTTP (RSS/Atom ou JSON). */
export class HttpFeedConnector implements WatchConnector {
  constructor(
    private readonly kind: 'rss' | 'api',
    private readonly opts: { fetch?: TextFetch; timeoutMs?: number } = {},
  ) {}

  async fetchItems(url: string): Promise<WatchFeedItem[]> {
    const doFetch = this.opts.fetch ?? (globalThis.fetch as unknown as TextFetch);
    const res = await doFetch(url, {
      headers: {
        accept:
          this.kind === 'rss'
            ? 'application/rss+xml, application/atom+xml, application/xml, text/xml'
            : 'application/feed+json, application/json',
        'user-agent': 'BioVigil-foreign-watch/1.0',
      },
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const text = await res.text();
    return this.kind === 'rss' ? parseFeed(text) : parseJsonFeed(JSON.parse(text));
  }
}

/** Connecteurs par défaut, par méthode. */
export function defaultConnectors(fetch?: TextFetch): Partial<Record<string, WatchConnector>> {
  return {
    rss: new HttpFeedConnector('rss', fetch ? { fetch } : {}),
    api: new HttpFeedConnector('api', fetch ? { fetch } : {}),
  };
}

/** Normalise un texte pour la comparaison (minuscules, sans accents). */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Substances dont un nom apparaît dans l'élément (mot entier). */
export function matchIngredients(
  item: WatchFeedItem,
  ingredients: readonly { substanceId: string; names: readonly string[] }[],
): string[] {
  const hay = ` ${normalize(`${item.title} ${item.summary ?? ''}`).replace(/[^a-z0-9]+/g, ' ')} `;
  return ingredients
    .filter((s) =>
      s.names.some((n) => {
        const needle = normalize(n)
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
        return needle.length > 2 && hay.includes(` ${needle} `);
      }),
    )
    .map((s) => s.substanceId);
}
