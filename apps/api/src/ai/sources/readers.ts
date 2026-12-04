/**
 * Lecture des sources publiques déjà présentes dans BioVigil (IA-01 §3) :
 * - **M3** : article (`m3_article`) — PMID, DOI, titre, résumé et langue **seulement**. Le contact
 *   de l'auteur correspondant (chiffré, PII), la liste des auteurs et la notice brute ne sont
 *   jamais lus (QO-IA-03, valeur prudente : titre + résumé) ;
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

/** Article M3 réduit aux champs publics admis. */
export interface M3ArticleSource {
  id: string;
  pmid: string | null;
  doi: string | null;
  title: string;
  abstract: string | null;
  language: string | null;
}

/** Avis public M5. */
export interface M5NoticeSource {
  kind: 'recall' | 'hc_announcement';
  ref: string;
  title: string;
  url: string | null;
  language: string;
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
export const M5_ITEM_SELECT = { id: true, title: true, url: true } as const;

/** Sous-ensemble du client Prisma utilisé (lecture seule). */
export interface SourceReadDb {
  m3Article: {
    findUnique(args: {
      where: { id: string };
      select: typeof M3_ARTICLE_SELECT;
    }): Promise<M3ArticleSource | null>;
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
    }): Promise<{ id: string; title: string; url: string } | null>;
  };
}

/** Lecteur M3 par Prisma (projection explicite). */
export class PrismaM3ArticleReader implements M3ArticleReader {
  constructor(private readonly db: Pick<SourceReadDb, 'm3Article'>) {}

  get(id: string): Promise<M3ArticleSource | null> {
    return this.db.m3Article.findUnique({ where: { id }, select: M3_ARTICLE_SELECT });
  }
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
