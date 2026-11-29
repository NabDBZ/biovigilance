/**
 * Connecteur `justice_xml` (S13, lois et règlements codifiés ; lot M5-21) : XML de chaque texte
 * suivi (`config.texts` : code, URL, articles suivis), date « à jour au » (`lims:current-date`)
 * et **empreinte par article suivi** : la comparaison au chargement précédent donne les articles
 * modifiés (`sec:<n°>`). Une observation par texte et par date « à jour au »
 * (`M5RegulatoryItem`, `docKind = regulation_final`). Reproduction : décret sur la reproduction
 * de la législation fédérale (REQ-M5-025 : jamais présenté comme version officielle).
 *
 * @packageDocumentation
 */
import { textHash } from '../../runner/formats.js';
import { ConnectorError, type ConnectorContext, type RawItem } from '../../runner/types.js';
import { BaseConnector, getOk, observe, type FetchedFile } from '../base.js';

/** Texte suivi. */
export interface TrackedText {
  code: string;
  title: string;
  url: string;
  /** Étiquettes des articles suivis (ex. `C.01.014.3`, `7`). Vide : tous. */
  sections: string[];
}

/** Textes suivis par défaut (§11.1 ; adresses XML **à confirmer** sur la table des matières). */
export const JUSTICE_TEXTS: TrackedText[] = [
  {
    code: 'DORS-2025-242',
    title: 'Règlement sur les substances désignées (RSD)',
    url: 'https://laws-lois.justice.gc.ca/fra/XML/DORS-2025-242.xml',
    sections: [],
  },
  {
    code: 'CRC-ch-870',
    title: 'Règlement sur les aliments et drogues',
    url: 'https://laws-lois.justice.gc.ca/fra/XML/C.R.C.,_ch._870.xml',
    sections: ['C.01.014', 'C.01.014.3', 'C.01.014.5', 'C.01A.004', 'C.08.004.1'],
  },
];

/** Version normalisée d'un texte : une clé `sec:<n°>` par article suivi. */
export type LawNorm = {
  externalId: string;
  code: string;
  title: string;
  url: string;
  docKind: 'regulation_final';
  currentTo: string;
  publishedAt: string;
  matchedKeywords: string[];
  searchText: string;
} & Record<`sec:${string}`, string>;

interface LawRaw {
  text: TrackedText;
  currentTo: string;
  sections: Record<string, string>;
}

/** Articles d'un XML de Justice (étiquette → texte brut). */
export function lawSections(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of xml.matchAll(/<Section\b[^>]*>([\s\S]*?)<\/Section>/g)) {
    const body = m[1] ?? '';
    const label = /<Label>([^<]+)<\/Label>/.exec(body)?.[1]?.trim();
    if (label)
      out[label] = body
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
  }
  return out;
}

/** Connecteur S13. */
export class JusticeXmlConnector extends BaseConnector<LawRaw, LawNorm> {
  readonly key = 'justice_xml';
  readonly version = '0.1.0';
  readonly defaultCron = '0 6 * * 2';
  readonly licence = { id: 'reproduction-order' as const };
  protected readonly search = { source: 'regulatory_web', sourceDetail: 'justice' };

  private texts(ctx?: ConnectorContext): TrackedText[] {
    const t = ctx?.config.texts;
    return Array.isArray(t) && t.length ? (t as TrackedText[]) : JUSTICE_TEXTS;
  }

  protected urls(ctx: ConnectorContext) {
    return this.texts(ctx).map((t) => t.url);
  }

  protected override async fetchFile(ctx: ConnectorContext, url: string): Promise<FetchedFile> {
    const r = await getOk(ctx, url, 'texte codifié');
    const text = this.texts(ctx).find((t) => t.url === url) as TrackedText;
    return { name: `${text.code}.xml`, url, body: r.body, headers: r.headers };
  }

  protected parse(file: FetchedFile, ctx?: ConnectorContext): LawRaw {
    const xml = new TextDecoder().decode(file.body);
    const code = file.name.replace(/\.xml$/, '');
    const text = this.texts(ctx).find((t) => t.code === code) ?? {
      code,
      title: code,
      url: file.url,
      sections: [],
    };
    const currentTo = /current-date="(\d{4}-\d{2}-\d{2})"/.exec(xml)?.[1];
    if (!currentTo)
      throw new ConnectorError('format_changed', `${code} : date « à jour au » absente`);
    const all = lawSections(xml);
    if (!Object.keys(all).length)
      throw new ConnectorError('format_changed', `${code} : aucun article`);
    const sections = text.sections.length
      ? Object.fromEntries(text.sections.map((s) => [s, all[s] ?? '']))
      : all;
    return { text, currentTo, sections };
  }

  normalize(item: RawItem<LawRaw>) {
    const { text, currentTo, sections } = item.payload;
    const n = {
      externalId: `${text.code}@${currentTo}`,
      code: text.code,
      title: `${text.title} — à jour au ${currentTo}`,
      url: text.url,
      docKind: 'regulation_final' as const,
      currentTo,
      publishedAt: currentTo,
      matchedKeywords: Object.keys(sections),
      searchText: text.title,
      ...Object.fromEntries(Object.entries(sections).map(([k, v]) => [`sec:${k}`, textHash(v)])),
    } as LawNorm;
    return [observe('regulatoryItems', text.code, n)];
  }

  /** Articles modifiés entre deux versions (diff par article suivi). */
  override diff(prev: LawNorm | undefined, next: LawNorm) {
    const d = super.diff(prev, next);
    if (d.kind !== 'changed') return d;
    return {
      kind: 'changed' as const,
      fields: (d.fields ?? []).filter((f) => f.field.startsWith('sec:') || f.field === 'currentTo'),
    };
  }
}
