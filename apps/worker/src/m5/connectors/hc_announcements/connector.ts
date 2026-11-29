/**
 * Connecteur `hc_announcements` (S12, annonces de Santé Canada sur les médicaments ; lot M5-20) :
 * page HTML (liste datée), flux Atom des nouvelles du GC et flux RSS « Conformité » (actif **à
 * confirmer**) ; **dédoublonnage par URL** (adresse normalisée : sans fragment ni paramètres de
 * suivi, barre oblique finale retirée). Type de document déduit du titre (ligne directrice,
 * consultation, formulaire, avis). Sortie : `M5RegulatoryItem` (alerte `regulatory_change` côté
 * API selon le score). Licence : conditions de Canada.ca.
 *
 * @packageDocumentation
 */
import { isoDay, parseFeed } from '../../runner/formats.js';
import type { ConnectorContext, RawItem } from '../../runner/types.js';
import { DEFAULT_KEYWORDS } from '../gazette/connector.js';
import { BaseConnector, configList, observe, type FetchedFile } from '../base.js';

/** Adresses par défaut (§11.1). */
export const HC_ANNOUNCEMENTS_URLS = [
  'https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements.html',
  'https://api.io.canada.ca/io-server/gc/news/en/v2?dept=departmentofhealth&sort=publishedDate&orderBy=desc&pick=50&format=atom',
  'https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/rss/dhp-mps/compli-conform-eng.xml',
];

/** Annonce normalisée. */
export interface AnnouncementNorm {
  externalId: string;
  title: string;
  url: string;
  docKind: 'guidance' | 'form' | 'notice' | 'policy';
  publishedAt: string | null;
  matchedKeywords: string[];
  searchText: string;
}

/** URL canonique (dédoublonnage). */
export function canonicalUrl(url: string): string {
  const u = new URL(url);
  u.hash = '';
  for (const k of [...u.searchParams.keys()])
    if (/^utm_|^wbdisable$/.test(k)) u.searchParams.delete(k);
  return u.toString().replace(/\/$/, '');
}

function kindOf(title: string): AnnouncementNorm['docKind'] {
  if (/guidance|ligne directrice|guide/i.test(title)) return 'guidance';
  if (/form\b|formulaire/i.test(title)) return 'form';
  if (/policy|politique/i.test(title)) return 'policy';
  return 'notice';
}

interface Entry {
  title: string;
  url: string;
  published: string | null;
}

/** Connecteur S12. */
export class HcAnnouncementsConnector extends BaseConnector<Entry[], AnnouncementNorm> {
  readonly key = 'hc_announcements';
  readonly version = '0.1.0';
  readonly defaultCron = '30 7 * * *';
  readonly licence = { id: 'Canada.ca-terms' as const };
  protected readonly search = { source: 'regulatory_web', sourceDetail: 'hc_web' };
  private keywords: string[] = DEFAULT_KEYWORDS;
  /** URL déjà vues pendant l'exécution (dédoublonnage entre page, Atom et RSS). */
  private seen = new Set<string>();

  override fetch(ctx: ConnectorContext): AsyncIterable<RawItem<Entry[]>> {
    this.seen = new Set();
    return super.fetch(ctx);
  }

  override parseManualUpload(file: Uint8Array, filename: string): AsyncIterable<RawItem<Entry[]>> {
    this.seen = new Set();
    return super.parseManualUpload(file, filename);
  }

  protected urls(ctx: ConnectorContext) {
    const urls = configList(ctx, 'urls');
    return urls.length ? urls : HC_ANNOUNCEMENTS_URLS;
  }

  protected parse(file: FetchedFile, ctx?: ConnectorContext): Entry[] {
    const kw = configList(ctx, 'keywords');
    if (kw.length) this.keywords = kw;
    const text = new TextDecoder().decode(file.body);
    if (/<(rss|feed)[\s>]/.test(text)) {
      return parseFeed(text).map((e) => ({
        title: e.title,
        url: e.link,
        published: isoDay(e.published),
      }));
    }
    // Page : éléments de liste « date – lien » (structure Canada.ca).
    const out: Entry[] = [];
    for (const m of text.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
      const li = m[1] ?? '';
      const a = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(li);
      const date = /(\d{4}-\d{2}-\d{2})/.exec(li)?.[1] ?? null;
      if (!a || !date) continue;
      out.push({
        title: (a[2] ?? '')
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
        url: new URL(
          a[1] as string,
          file.url.startsWith('http') ? file.url : 'https://www.canada.ca/',
        ).toString(),
        published: date,
      });
    }
    return out;
  }

  normalize(item: RawItem<Entry[]>) {
    const seen = this.seen;
    const out = [];
    for (const e of item.payload) {
      const url = canonicalUrl(e.url);
      if (seen.has(url)) continue;
      seen.add(url);
      const lower = e.title.toLowerCase();
      const n: AnnouncementNorm = {
        externalId: url,
        title: e.title,
        url,
        docKind: kindOf(e.title),
        publishedAt: e.published,
        matchedKeywords: this.keywords.filter((k) => lower.includes(k.toLowerCase())),
        searchText: e.title,
      };
      out.push(observe('regulatoryItems', url, n));
    }
    return out;
  }
}
