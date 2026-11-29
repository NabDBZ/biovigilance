/**
 * Connecteur `gazette` (S11, Gazette du Canada ; lot M5-19) : flux RSS de la Partie I et de la
 * Partie II, puis HTML de chaque avis ; filtrage par mots-clés FR/EN (§3.5) ; extraction du n° DORS,
 * de la date d'entrée en vigueur et de la date limite de commentaires (« dans les N jours suivant la
 * date de publication »). Sortie : `M5RegulatoryItem`. Reproduction : décret sur la reproduction de
 * la législation fédérale (REQ-M5-025).
 *
 * @packageDocumentation
 */
import { contentHash, diffFields } from '../../runner/runner.js';
import {
  ConnectorError,
  type ConnectorContext,
  type Observation,
  type RawItem,
  type RunSummary,
  type SourceConnector,
} from '../../runner/types.js';

/** Mots-clés de départ (§3.5, FR et EN ; configurables). */
export const DEFAULT_KEYWORDS = [
  'substances désignées',
  'designated substances',
  'LRCDAS',
  'CDSA',
  'aliments et drogues',
  'food and drug',
  "licence d'établissement",
  'establishment licence',
  'présentation abrégée',
  'abbreviated',
  'frais',
  'fees',
  'norme de service',
  'service standard',
  'pénurie',
  'shortage',
  'étiquetage',
  'labelling',
  'pharmacovigilance',
  'rappel',
  'recall',
  'opioïdes',
  'opioids',
  'brevets',
  'patent',
];

/** Avis normalisé. */
export interface GazetteItem {
  externalId: string;
  title: string;
  url: string;
  part: 'I' | 'II';
  docKind: 'regulation_proposed' | 'regulation_final' | 'notice';
  publishedAt: string | null;
  effectiveDate: string | null;
  commentDeadline: string | null;
  sorNumber: string | null;
  matchedKeywords: string[];
}

interface GazetteRaw {
  title: string;
  link: string;
  guid: string;
  pubDate: string | null;
  part: 'I' | 'II';
  html: string;
}

const tag = (xml: string, name: string) =>
  new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`)
    .exec(xml)?.[1]
    ?.trim() ?? null;

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** « 1er juin 2027 », « 15 juin 2027 » → AAAA-MM-JJ. */
export function parseFrenchDate(s: string): string | null {
  const m =
    /(\d{1,2})(?:er)?\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+(\d{4})/i.exec(
      s,
    );
  if (!m) return null;
  const month = MONTHS_FR.indexOf((m[2] as string).toLowerCase()) + 1;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
}

/** Connecteur S11. */
export class GazetteConnector implements SourceConnector<GazetteRaw, GazetteItem> {
  readonly key = 'gazette';
  readonly version = '0.1.0';
  readonly defaultCron = '0 */2 * * 3,5';
  readonly licence = { id: 'reproduction-order' as const };

  async healthcheck(ctx: ConnectorContext) {
    const feeds = this.feeds(ctx);
    const r = await ctx.http.get(feeds[0]?.url ?? '');
    return { ok: r.status === 200 };
  }

  private feeds(ctx: ConnectorContext): { url: string; part: 'I' | 'II' }[] {
    return (
      (ctx.config.feeds as { url: string; part: 'I' | 'II' }[] | undefined) ?? [
        { url: 'https://www.gazette.gc.ca/rss/p1-fra.xml', part: 'I' },
        { url: 'https://www.gazette.gc.ca/rss/p2-fra.xml', part: 'II' },
      ]
    );
  }

  async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<GazetteRaw>> {
    for (const feed of this.feeds(ctx)) {
      const r = await ctx.http.get(feed.url);
      if (r.status !== 200) throw new ConnectorError('http_error', `RSS ${r.status}`);
      const xml = new TextDecoder().decode(r.body);
      if (!xml.includes('<rss') && !xml.includes('<channel'))
        throw new ConnectorError('format_changed', 'RSS attendu');
      await ctx.storeRaw(`rss-${feed.part}.xml`, r.body, 'application/rss+xml');
      for (const it of xml.split('<item>').slice(1)) {
        const link = tag(it, 'link');
        if (!link) continue;
        const page = await ctx.http.get(link);
        const stored = await ctx.storeRaw(
          `notice-${contentHash(link).slice(0, 12)}.html`,
          page.body,
          'text/html',
        );
        yield {
          externalId: tag(it, 'guid') ?? link,
          fetchedAt: new Date(),
          payload: {
            title: tag(it, 'title') ?? '',
            link,
            guid: tag(it, 'guid') ?? link,
            pubDate: tag(it, 'pubDate'),
            part: feed.part,
            html: new TextDecoder().decode(page.body),
          },
          ...stored,
        };
      }
    }
  }

  private keywords: string[] = DEFAULT_KEYWORDS;

  /** Mots-clés de la configuration (sinon ceux du §3.5). */
  withKeywords(k: string[] | undefined): this {
    if (k?.length) this.keywords = k;
    return this;
  }

  normalize(item: RawItem<GazetteRaw>): Observation<GazetteItem>[] {
    const p = item.payload;
    const text = strip(p.html);
    const hay = `${p.title} ${text}`.toLowerCase();
    const matched = this.keywords.filter((k) => hay.includes(k.toLowerCase()));
    if (!matched.length) return [];
    const published = p.pubDate ? new Date(p.pubDate) : null;
    const within =
      /dans les (\d+) jours suivant la date de publication|within (\d+) days after the date of publication/i.exec(
        text,
      );
    const days = within ? Number(within[1] ?? within[2]) : null;
    const commentDeadline =
      published && days ? isoDay(new Date(published.getTime() + days * 86_400_000)) : null;
    const eff = /entre(?:nt)? en vigueur (?:le )?([^.;]+)/i.exec(text);
    const n: GazetteItem = {
      externalId: p.guid,
      title: p.title,
      url: p.link,
      part: p.part,
      docKind:
        p.part === 'II'
          ? 'regulation_final'
          : /projet de règlement|proposed regulation/i.test(hay)
            ? 'regulation_proposed'
            : 'notice',
      publishedAt: published ? isoDay(published) : null,
      effectiveDate: eff ? parseFrenchDate(eff[1] ?? '') : null,
      commentDeadline,
      sorNumber: /DORS\/\d{4}-\d+|SOR\/\d{4}-\d+/.exec(text)?.[0] ?? null,
      matchedKeywords: matched,
    };
    return [
      { table: 'regulatoryItems', key: n.externalId, normalized: n, contentHash: contentHash(n) },
    ];
  }

  diff(prev: GazetteItem | undefined, next: GazetteItem) {
    return diffFields(
      prev as unknown as Record<string, unknown> | undefined,
      next as unknown as Record<string, unknown>,
    );
  }

  toSearchRecord(ctx: ConnectorContext, summary: RunSummary) {
    return {
      source: 'gazette',
      sourceDetail: 'gazette',
      query: `RSS Parties I et II ; mots-clés : ${this.keywords.length}`,
      endpointUrl: this.feeds(ctx)[0]?.url ?? '',
      resultsCount: summary.itemsFetched,
      resultSummary: `${summary.itemsFetched} avis lus ; ${summary.itemsNew} pertinents nouveaux`,
    };
  }
}
