/**
 * Métadonnées bibliographiques des sources citées, pour l'annexe 7 du RSA (bibliographie
 * Vancouver, `applyBibliography`) : projection explicite de `ai_source_document` partagée par
 * l'injection du brouillon (L4) et la relecture (L7). Demande
 * `2026-12-04-ia-l5-metadonnees-bibliographiques` : auteurs (format NLM), revue, date, volume,
 * numéro, pages, lus dans l'article M3 d'origine à l'ingestion.
 *
 * @packageDocumentation
 */
import type { AiSourceType } from '@biovigil/contracts/ai';
import type { BibliographicSource } from '@biovigil/documents/editor/ai-draft';

/** Colonnes lues (aucune autre). */
export const BIBLIOGRAPHIC_SOURCE_SELECT = {
  id: true,
  type: true,
  title: true,
  pmid: true,
  doi: true,
  publishedOn: true,
  bibAuthors: true,
  bibJournal: true,
  bibVolume: true,
  bibIssue: true,
  bibPages: true,
} as const;

/** Ligne lue. */
export interface BibliographicSourceRow {
  id: string;
  type: string;
  title: string;
  pmid: string | null;
  doi: string | null;
  publishedOn: string | null;
  bibAuthors: string[];
  bibJournal: string | null;
  bibVolume: string | null;
  bibIssue: string | null;
  bibPages: string | null;
}

/** Port de lecture (sous-ensemble du client Prisma). */
export interface BibliographicSourceDb {
  aiSourceDocument: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: typeof BIBLIOGRAPHIC_SOURCE_SELECT;
    }): Promise<BibliographicSourceRow[]>;
  };
}

/** Source bibliographique d'une ligne ; les champs absents sont omis (signalés par L5). */
export function toBibliographicSource(r: BibliographicSourceRow): BibliographicSource {
  // Sources antérieures à la migration `ia_09` (ou doublures) : aucun auteur.
  const authors = r.bibAuthors ?? [];
  return {
    id: r.id,
    type: r.type as AiSourceType,
    title: r.title,
    ...(authors.length > 0 ? { authors: [...authors] } : {}),
    ...(r.bibJournal ? { journal: r.bibJournal } : {}),
    ...(r.publishedOn ? { publishedOn: r.publishedOn } : {}),
    ...(r.bibVolume ? { volume: r.bibVolume } : {}),
    ...(r.bibIssue ? { issue: r.bibIssue } : {}),
    ...(r.bibPages ? { pages: r.bibPages } : {}),
    ...(r.pmid ? { pmid: r.pmid } : {}),
    ...(r.doi ? { doi: r.doi } : {}),
  };
}

/** Sources bibliographiques des identifiants donnés. */
export async function readBibliographicSources(
  db: BibliographicSourceDb,
  ids: readonly string[],
): Promise<BibliographicSource[]> {
  if (ids.length === 0) return [];
  const rows = await db.aiSourceDocument.findMany({
    where: { id: { in: [...ids] } },
    select: BIBLIOGRAPHIC_SOURCE_SELECT,
  });
  return rows.map(toBibliographicSource);
}
