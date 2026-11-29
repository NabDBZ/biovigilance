/**
 * Connecteur générique `html_watch` (S14 à S18 ; lots M5-22 à M5-25) : pour chaque page
 * configurée, date `dcterms.modified`, empreinte du **contenu principal** (sans menus) et texte ;
 * un changement d'empreinte donne une observation `M5RegulatoryItem` (`docKind` de la page).
 *
 * - Pages de frais et de normes (S14) : les lignes des tableaux désignées par la configuration
 *   (`rows` : code du référentiel, motif de la 1re cellule, colonne) donnent une **proposition**
 *   de référentiel (`referenceProposals`), jamais appliquée sans double vérification
 *   (REQ-M5-028, côté API).
 * - Analyseurs propres à une source (`parser`) : infolettres de la RAMQ (S15), avis au ministre
 *   de l'INESSS (S16) ; voir `parsers/`.
 * - `mode: "manual"` (défaut de S15) : aucune lecture automatisée ; seul le téléversement d'une
 *   capture ou d'un fichier (mode dégradé) est accepté.
 *
 * Configuration par défaut : `configs/s14.json` … `s18.json` (motifs et colonnes **à confirmer**
 * sur les pages publiées), remplacée par `M5Source.config`.
 *
 * @packageDocumentation
 */
import { dctermsModified, htmlTables, isoDay, mainText, textHash } from '../../runner/formats.js';
import { ConnectorError, type ConnectorContext, type RawItem } from '../../runner/types.js';
import { DEFAULT_KEYWORDS } from '../gazette/connector.js';
import { BaseConnector, getOk, observe, type FetchedFile } from '../base.js';
import { parseInesss } from './parsers/inesss.js';
import { parseRamq } from './parsers/ramq.js';
import s14 from '../configs/s14.json' with { type: 'json' };
import s15 from '../configs/s15.json' with { type: 'json' };
import s16 from '../configs/s16.json' with { type: 'json' };
import s17 from '../configs/s17.json' with { type: 'json' };
import s18 from '../configs/s18.json' with { type: 'json' };

/** Ligne d'un tableau de frais ou de normes à suivre. */
export interface WatchRow {
  code: string;
  kind: 'fee' | 'standard';
  /** Motif (insensible à la casse) de la 1re cellule de la ligne. */
  match: string;
  /** Colonne de la valeur (défaut : dernière colonne numérique). */
  column?: number;
}

/** Page surveillée. */
export interface WatchPage {
  url: string;
  title: string;
  docKind: string;
  parser?: 'ramq' | 'inesss';
  rows?: WatchRow[];
}

/** Configuration d'une source `html_watch`. */
export interface HtmlWatchConfig {
  sourceCode: string;
  jurisdiction: 'federal' | 'quebec' | 'pan_canadian';
  mode?: 'auto' | 'manual';
  pages: WatchPage[];
  keywords?: string[];
}

const DEFAULTS: Record<string, HtmlWatchConfig> = {
  S14: s14 as HtmlWatchConfig,
  S15: s15 as HtmlWatchConfig,
  S16: s16 as HtmlWatchConfig,
  S17: s17 as HtmlWatchConfig,
  S18: s18 as HtmlWatchConfig,
};

/** Configuration par défaut d'une source (`configs/s14.json` …). */
export function htmlWatchDefaults(sourceCode: string): HtmlWatchConfig | undefined {
  const c = DEFAULTS[sourceCode];
  return c ? structuredClone(c) : undefined;
}

/** Observation d'une page (ou d'un élément extrait par un analyseur). */
export interface PageNorm {
  externalId: string;
  title: string;
  url: string;
  docKind: string;
  jurisdiction: string;
  publishedAt: string | null;
  pageModified: string | null;
  textHash: string;
  matchedKeywords: string[];
  searchText: string;
  referenceProposals: {
    kind: 'fee' | 'standard';
    code: string;
    amountCad?: string;
    totalDays?: number;
    effectiveFrom: string;
    sourceUrl: string;
  }[];
}

interface PageRaw {
  page: WatchPage;
  config: HtmlWatchConfig;
  html: string;
}

const MONTHS: Record<string, string> = {
  january: '01',
  janvier: '01',
  february: '02',
  février: '02',
  march: '03',
  mars: '03',
  april: '04',
  avril: '04',
  may: '05',
  mai: '05',
  june: '06',
  juin: '06',
  july: '07',
  juillet: '07',
  august: '08',
  août: '08',
  september: '09',
  septembre: '09',
  october: '10',
  octobre: '10',
  november: '11',
  novembre: '11',
  december: '12',
  décembre: '12',
};

/** Date d'un libellé « April 1, 2027 » ou « 1er avril 2027 ». */
export function textDate(text: string): string | null {
  const en = /([A-Za-zéû]+)\s+(\d{1,2}),\s+(\d{4})/.exec(text);
  if (en && MONTHS[en[1]?.toLowerCase() ?? '']) {
    return `${en[3]}-${MONTHS[(en[1] as string).toLowerCase()]}-${String(en[2]).padStart(2, '0')}`;
  }
  const fr = /(\d{1,2})(?:er)?\s+([a-zéû]+)\s+(\d{4})/i.exec(text);
  if (fr && MONTHS[fr[2]?.toLowerCase() ?? '']) {
    return `${fr[3]}-${MONTHS[(fr[2] as string).toLowerCase()]}-${String(fr[1]).padStart(2, '0')}`;
  }
  return isoDay(text);
}

/** Montant « 1 049 $ » ou « $1,049.00 » en chaîne décimale. */
export function parseAmount(cell: string): string | null {
  const m =
    /(\d{1,3}(?:[\s\u00a0,]\d{3})*(?:[.,]\d{2})?)\s*\$|\$\s*(\d{1,3}(?:[\s\u00a0,]\d{3})*(?:\.\d{2})?)/.exec(
      cell,
    );
  const raw = m?.[1] ?? m?.[2];
  if (!raw) return null;
  const fr = /,\d{2}$/.test(raw) && !/\.\d{2}$/.test(raw);
  const n = fr ? raw.replace(/[\s\u00a0]/g, '').replace(',', '.') : raw.replace(/[\s\u00a0,]/g, '');
  return Number(n).toFixed(2);
}

/** Propositions de référentiel extraites des tableaux d'une page. */
export function extractRows(
  html: string,
  page: WatchPage,
  fallbackDay: string,
): PageNorm['referenceProposals'] {
  const out: PageNorm['referenceProposals'] = [];
  const tables = htmlTables(html);
  for (const rule of page.rows ?? []) {
    for (const t of tables) {
      const head = t[0] ?? [];
      const row = t.find((r) => (r[0] ?? '').toLowerCase().includes(rule.match.toLowerCase()));
      if (!row) continue;
      const col =
        rule.column ??
        [...row.keys()]
          .reverse()
          .find(
            (i) =>
              i > 0 && (rule.kind === 'fee' ? parseAmount(row[i] ?? '') : /\d/.test(row[i] ?? '')),
          ) ??
        -1;
      const cell = row[col] ?? '';
      const effectiveFrom = textDate(head[col] ?? '') ?? fallbackDay;
      if (rule.kind === 'fee') {
        const amount = parseAmount(cell);
        if (amount)
          out.push({
            kind: 'fee',
            code: rule.code,
            amountCad: amount,
            effectiveFrom,
            sourceUrl: page.url,
          });
      } else {
        const days = Number(/(\d+)/.exec(cell)?.[1]);
        if (days > 0)
          out.push({
            kind: 'standard',
            code: rule.code,
            totalDays: days,
            effectiveFrom,
            sourceUrl: page.url,
          });
      }
      break;
    }
  }
  return out;
}

/** Connecteur générique S14 à S18. */
export class HtmlWatchConnector extends BaseConnector<PageRaw, PageNorm> {
  readonly key = 'html_watch';
  readonly version = '0.1.0';
  readonly defaultCron = '0 7 * * *';
  readonly licence = { id: 'Canada.ca-terms' as const };
  protected readonly search = { source: 'regulatory_web', sourceDetail: 'hc_web' };

  private config(ctx: ConnectorContext): HtmlWatchConfig {
    const base = htmlWatchDefaults(ctx.sourceCode);
    const merged = {
      ...(base ?? {}),
      ...(ctx.config as Partial<HtmlWatchConfig>),
    } as HtmlWatchConfig;
    if (!Array.isArray(merged.pages) || !merged.pages.length) {
      throw new ConnectorError(
        'format_changed',
        `html_watch : aucune page configurée (${ctx.sourceCode})`,
      );
    }
    return { ...merged, sourceCode: ctx.sourceCode };
  }

  protected urls(ctx: ConnectorContext) {
    try {
      return this.config(ctx).pages.map((p) => p.url);
    } catch {
      return [];
    }
  }

  override async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<PageRaw>> {
    const config = this.config(ctx);
    if (config.mode === 'manual') {
      throw new ConnectorError(
        'network_disabled',
        `${ctx.sourceCode} : mode manuel (téléversement seulement)`,
      );
    }
    for (const page of config.pages) {
      const r = await getOk(ctx, page.url, ctx.sourceCode);
      const stored = await ctx.storeRaw(
        `${textHash(page.url).slice(0, 16)}.html`,
        r.body,
        'text/html',
      );
      yield {
        externalId: page.url,
        fetchedAt: new Date(),
        payload: { page, config, html: new TextDecoder().decode(r.body) },
        ...stored,
      };
    }
  }

  /** Mode dégradé : page enregistrée (HTML) ; la 1re page de la configuration par défaut. */
  protected parse(file: FetchedFile, ctx?: ConnectorContext): PageRaw {
    const code = /^(S\d{2})/.exec(file.name)?.[1] ?? ctx?.sourceCode ?? 'S14';
    const config = htmlWatchDefaults(code);
    const page =
      config?.pages.find((p) => file.name.includes(textHash(p.url).slice(0, 16))) ??
      config?.pages[0];
    if (!config || !page)
      throw new ConnectorError('format_changed', `html_watch : configuration ${code} absente`);
    return { page, config, html: new TextDecoder().decode(file.body) };
  }

  normalize(item: RawItem<PageRaw>) {
    const { page, config, html } = item.payload;
    const modified = isoDay(dctermsModified(html));
    const text = mainText(html);
    const keywords = config.keywords ?? DEFAULT_KEYWORDS;
    const lower = text.toLowerCase();
    const base = {
      docKind: page.docKind,
      jurisdiction: config.jurisdiction,
      matchedKeywords: keywords.filter((k) => lower.includes(k.toLowerCase())),
    };
    if (page.parser === 'ramq' || page.parser === 'inesss') {
      const entries =
        page.parser === 'ramq' ? parseRamq(html, page.url) : parseInesss(html, page.url);
      return entries.map((e) =>
        observe('regulatoryItems', e.url, {
          ...base,
          externalId: e.url,
          title: e.title,
          url: e.url,
          docKind: e.docKind ?? page.docKind,
          publishedAt: e.publishedAt,
          pageModified: modified,
          textHash: textHash(e.title),
          searchText: e.title,
          referenceProposals: [],
        } satisfies PageNorm),
      );
    }
    const n: PageNorm = {
      ...base,
      externalId: page.url,
      title: page.title,
      url: page.url,
      publishedAt: modified,
      pageModified: modified,
      textHash: textHash(text),
      searchText: text.slice(0, 5000),
      referenceProposals: extractRows(
        html,
        page,
        modified ?? new Date().toISOString().slice(0, 10),
      ),
    };
    return [observe('regulatoryItems', page.url, n)];
  }

  /** Seule l'empreinte du contenu principal compte (la date seule ne suffit pas). */
  override diff(prev: PageNorm | undefined, next: PageNorm) {
    if (!prev) return { kind: 'new' as const };
    if (prev.textHash === next.textHash) return { kind: 'unchanged' as const };
    return super.diff(prev, next);
  }
}
