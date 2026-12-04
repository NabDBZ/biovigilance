/**
 * Lecture des sources publiques déjà présentes dans BioVigil (IA-01 §3) :
 * - **M3** : article (`m3_article`) — PMID, DOI, titre, résumé et langue pour le texte de la source
 *   (QO-IA-03, valeur prudente : titre + résumé) ; à part, les **métadonnées bibliographiques
 *   publiées** de l'annexe 7 (demande `2026-12-04-ia-l5-metadonnees-bibliographiques`) : noms des
 *   auteurs réduits au format NLM « Nom AB » (jamais l'affiliation), revue, date, volume, numéro,
 *   pages. Le contact de l'auteur correspondant (chiffré, PII) et la notice brute ne sont jamais
 *   lus ; les métadonnées bibliographiques ne sont jamais envoyées au modèle ;
 * - **M5** : rappels publics (`m5_recall`) et avis de Santé Canada (`m5_regulatory_item` de la
 *   source `hc_announcements`) — champs publics seulement.
 *
 * Lecture seule, par projection explicite (`select`) : la liste blanche des colonnes est déclarée
 * ici et vérifiée par les tests. Écart à CLAUDE.md §3 (lecture par l'API publique du module) :
 * M3 et M5 n'exposent pas encore ces lectures en service ; dette acceptée, à remplacer par leurs
 * services publics (`docs/contract-requests/2026-12-04-ia-l3-sources.md`).
 *
 * @packageDocumentation
 */

import type { AiBibliographic } from '@biovigil/contracts/ai';

/** Article M3 réduit aux champs publics admis. */
export interface M3ArticleSource {
  id: string;
  pmid: string | null;
  doi: string | null;
  title: string;
  abstract: string | null;
  language: string | null;
  /** Métadonnées bibliographiques (annexe 7) ; absentes si M3 ne les a pas. */
  bibliographic?: AiBibliographic | null;
}

/** Avis public M5. */
export interface M5NoticeSource {
  kind: 'recall' | 'hc_announcement';
  ref: string;
  title: string;
  url: string | null;
  language: string;
  /** Date de publication (`AAAA-MM-JJ`, heure de l'Est) si M5 la connaît. */
  publishedOn?: string | null;
  /** Champs publics, dans l'ordre d'affichage (clé de libellé → texte). */
  fields: { key: 'title' | 'product' | 'issue' | 'category'; text: string | null }[];
}

/** Lecteur des articles M3. */
export interface M3ArticleReader {
  get(id: string): Promise<M3ArticleSource | null>;
}

/** Lecteur des avis M5. */
export interface M5NoticeReader {
  get(ref: string): Promise<M5NoticeSource | null>;
}

/** Colonnes de `m3_article` admises (liste blanche ; jamais `correspondingAuthorContact`). */
export const M3_ARTICLE_SELECT = {
  id: true,
  pmid: true,
  doi: true,
  title: true,
  abstract: true,
  language: true,
} as const;

/**
 * Colonnes bibliographiques de `m3_article` admises (annexe 7). `authors` est lu pour les seuls
 * noms (`last`, `fore`) : l'affiliation est écartée par {@link nlmAuthorName}.
 */
export const M3_ARTICLE_BIBLIOGRAPHIC_SELECT = {
  authors: true,
  journal: true,
  journalAbbrev: true,
  pubDate: true,
  pubYear: true,
  volume: true,
  issue: true,
  pages: true,
} as const;

/** Ligne bibliographique de `m3_article`. */
export interface M3ArticleBibliographicRow {
  authors: unknown;
  journal: string | null;
  journalAbbrev: string | null;
  pubDate: string | null;
  pubYear: number | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
}

/** Colonnes de `m5_recall` admises. */
export const M5_RECALL_SELECT = {
  nid: true,
  title: true,
  url: true,
  product: true,
  issue: true,
  category: true,
  lang: true,
} as const;

/** Colonnes de `m5_regulatory_item` admises. */
export const M5_ITEM_SELECT = { id: true, title: true, url: true, publishedAt: true } as const;

/** Sous-ensemble du client Prisma utilisé (lecture seule). */
export interface SourceReadDb {
  m3Article: {
    findUnique(args: {
      where: { id: string };
      select: typeof M3_ARTICLE_SELECT & typeof M3_ARTICLE_BIBLIOGRAPHIC_SELECT;
    }): Promise<(Omit<M3ArticleSource, 'bibliographic'> & M3ArticleBibliographicRow) | null>;
  };
  m5Recall: {
    findUnique(args: { where: { nid: string }; select: typeof M5_RECALL_SELECT }): Promise<{
      nid: string;
      title: string;
      url: string;
      product: string | null;
      issue: string | null;
      category: string | null;
      lang: string;
    } | null>;
  };
  m5Source: {
    findFirst(args: {
      where: { connectorKey: string };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
  m5RegulatoryItem: {
    findFirst(args: {
      where: { id: string; sourceId: string; deletedAt: null };
      select: typeof M5_ITEM_SELECT;
    }): Promise<{ id: string; title: string; url: string; publishedAt: Date | null } | null>;
  };
}

/** Lecteur M3 par Prisma (projection explicite). */
export class PrismaM3ArticleReader implements M3ArticleReader {
  constructor(private readonly db: Pick<SourceReadDb, 'm3Article'>) {}

  async get(id: string): Promise<M3ArticleSource | null> {
    const row = await this.db.m3Article.findUnique({
      where: { id },
      select: { ...M3_ARTICLE_SELECT, ...M3_ARTICLE_BIBLIOGRAPHIC_SELECT },
    });
    if (!row) return null;
    return {
      id: row.id,
      pmid: row.pmid,
      doi: row.doi,
      title: row.title,
      abstract: row.abstract,
      language: row.language,
      bibliographic: bibliographicOf(row),
    };
  }
}

// ───────────────────────────── Bibliographie (annexe 7) ─────────────────────────────

const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

/**
 * Date PubMed telle que publiée (`2027 Jan 15`, `2027 Jan`, `2026 Dec-2027 Jan`, `2025 Spring`)
 * vers `AAAA`, `AAAA-MM` ou `AAAA-MM-JJ` (premier élément d'un intervalle ; saison = année).
 */
export function partialIsoDate(pubDate: string | null, pubYear: number | null): string | undefined {
  const m = pubDate
    ? /^(\d{4})(?:[ -]([A-Za-z]{3}|\d{1,2})[a-z]*(?:[ -](\d{1,2})(?!\d))?)?/.exec(pubDate)
    : null;
  if (!m) return pubYear && pubYear > 999 && pubYear < 10_000 ? String(pubYear) : undefined;
  const [, year, rawMonth, day] = m;
  const month = rawMonth
    ? /^\d+$/.test(rawMonth)
      ? rawMonth.padStart(2, '0')
      : MONTHS[rawMonth.toLowerCase()]
    : undefined;
  if (!month || Number(month) < 1 || Number(month) > 12) return year;
  if (!day || Number(day) < 1 || Number(day) > 31) return `${year}-${month}`;
  return `${year}-${month}-${day.padStart(2, '0')}`;
}

/**
 * Nom d'auteur au format NLM / Vancouver : `Nom AB` (initiales sans diacritique des prénoms,
 * traits d'union compris) ; auteur collectif tel quel. Toute autre donnée (affiliation, courriel) est écartée.
 */
export function nlmAuthorName(author: unknown): string | undefined {
  if (!author || typeof author !== 'object') return undefined;
  const { last, fore } = author as { last?: unknown; fore?: unknown };
  const name = typeof last === 'string' ? last.trim() : '';
  if (!name) return undefined;
  const initials =
    typeof fore === 'string'
      ? fore
          .split(/[\s-]+/)
          .map((part) =>
            part
              .normalize('NFD')
              .replace(/[^\p{L}]/gu, '')
              .charAt(0)
              .toUpperCase(),
          )
          .join('')
      : '';
  return (initials ? `${name} ${initials}` : name).slice(0, 200);
}

/** Liste d'auteurs M3 (JSON) vers au plus 100 noms NLM. */
export function nlmAuthors(authors: unknown): string[] {
  return (Array.isArray(authors) ? authors : [])
    .map(nlmAuthorName)
    .filter((a): a is string => Boolean(a))
    .slice(0, 100);
}

/** Colonnes de `m3_article` lues pour les auteurs de plusieurs articles (annexe 7). */
export const M3_ARTICLE_AUTHORS_SELECT = { id: true, authors: true } as const;

/** Port de lecture des auteurs M3 (sous-ensemble du client Prisma). */
export interface M3AuthorsDb {
  m3Article: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: typeof M3_ARTICLE_AUTHORS_SELECT;
    }): Promise<{ id: string; authors: unknown }[]>;
  };
}

/**
 * Auteurs (format NLM) des articles M3 donnés, par identifiant. Les tables IA ne copient aucun
 * nom de personne : la bibliographie les lit ici, à la demande.
 */
export async function readM3Authors(
  db: M3AuthorsDb,
  articleIds: readonly string[],
): Promise<Map<string, string[]>> {
  const ids = [...new Set(articleIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.m3Article.findMany({
    where: { id: { in: ids } },
    select: M3_ARTICLE_AUTHORS_SELECT,
  });
  return new Map(rows.map((r) => [r.id, nlmAuthors(r.authors)]));
}

const clip = (v: string | null, max: number): string | undefined => {
  const t = v?.trim();
  return t ? t.slice(0, max) : undefined;
};

/** Métadonnées bibliographiques d'un article M3 ; `null` si aucune n'est connue. */
export function bibliographicOf(row: M3ArticleBibliographicRow): AiBibliographic | null {
  const authors = nlmAuthors(row.authors);
  const journal = clip(row.journalAbbrev, 300) ?? clip(row.journal, 300);
  const publishedOn = partialIsoDate(row.pubDate, row.pubYear);
  const volume = clip(row.volume, 50);
  const issue = clip(row.issue, 50);
  const pages = clip(row.pages, 50);
  const out: AiBibliographic = {
    authors,
    ...(journal ? { journal } : {}),
    ...(publishedOn ? { publishedOn } : {}),
    ...(volume ? { volume } : {}),
    ...(issue ? { issue } : {}),
    ...(pages ? { pages } : {}),
  };
  return Object.keys(out).length === 1 && authors.length === 0 ? null : out;
}

/** Date civile en heure de l'Est (`AAAA-MM-JJ`). */
export function torontoDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Connecteur M5 des avis de Santé Canada. */
const HC_ANNOUNCEMENTS_CONNECTOR = 'hc_announcements';

/** Lecteur M5 par Prisma (projection explicite). */
export class PrismaM5NoticeReader implements M5NoticeReader {
  constructor(
    private readonly db: Pick<SourceReadDb, 'm5Recall' | 'm5Source' | 'm5RegulatoryItem'>,
  ) {}

  async get(ref: string): Promise<M5NoticeSource | null> {
    const [kind, id] = splitRef(ref);
    if (kind === 'recall') {
      const r = await this.db.m5Recall.findUnique({ where: { nid: id }, select: M5_RECALL_SELECT });
      if (!r) return null;
      return {
        kind,
        ref,
        title: r.title,
        url: r.url,
        language: r.lang,
        fields: [
          { key: 'title', text: r.title },
          { key: 'product', text: r.product },
          { key: 'issue', text: r.issue },
          { key: 'category', text: r.category },
        ],
      };
    }
    const source = await this.db.m5Source.findFirst({
      where: { connectorKey: HC_ANNOUNCEMENTS_CONNECTOR },
      select: { id: true },
    });
    if (!source) return null;
    const item = await this.db.m5RegulatoryItem.findFirst({
      where: { id, sourceId: source.id, deletedAt: null },
      select: M5_ITEM_SELECT,
    });
    if (!item) return null;
    // Les avis sont publiés en français et en anglais ; la langue n'est pas stockée par M5.
    return {
      kind,
      ref,
      title: item.title,
      url: item.url,
      language: 'und',
      publishedOn: item.publishedAt ? torontoDate(item.publishedAt) : null,
      fields: [{ key: 'title', text: item.title }],
    };
  }
}

/** `recall:<nid>` ou `hc_announcement:<id>`. */
export function splitRef(ref: string): ['recall' | 'hc_announcement', string] {
  const i = ref.indexOf(':');
  const kind = ref.slice(0, i);
  if (i <= 0 || (kind !== 'recall' && kind !== 'hc_announcement')) {
    throw new RangeError('référence d’avis M5 invalide');
  }
  return [kind, ref.slice(i + 1)];
}
