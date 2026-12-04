/**
 * Repérage d'une section d'un document TipTap par son identifiant stable (`attrs.sectionId`,
 * extension `SectionId`, IA-01 §2). Fonctions pures sur le JSON.
 *
 * @packageDocumentation
 */
import type { JSONContent } from '@tiptap/core';

/** Plage d'une section dans les blocs de premier niveau du document. */
export interface SectionRange {
  /** Indice du bloc qui porte le `sectionId` (titre ou paragraphe). */
  start: number;
  /** Indice exclusif de fin : prochain bloc porteur d'un `sectionId`, titre de même niveau ou fin. */
  end: number;
}

function sectionIdOf(node: JSONContent | undefined): string | null {
  const v = node?.attrs?.['sectionId'];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function headingLevel(node: JSONContent | undefined): number | null {
  if (node?.type !== 'heading') return null;
  const level = Number(node.attrs?.['level'] ?? 1);
  return Number.isFinite(level) ? level : 1;
}

/**
 * Plage de la section `sectionId` (sans ses sous-sections : la section `asr.7` s'arrête au titre
 * `asr.7.1`) ; `null` si aucun bloc ne porte cet identifiant.
 */
export function findSectionRange(doc: JSONContent, sectionId: string): SectionRange | null {
  const blocks = doc.content ?? [];
  const start = blocks.findIndex((b) => sectionIdOf(b) === sectionId);
  if (start < 0) return null;
  const level = headingLevel(blocks[start]);
  let end = start + 1;
  for (; end < blocks.length; end += 1) {
    const b = blocks[end];
    if (sectionIdOf(b)) break;
    // Titre ajouté à la main, de niveau égal ou supérieur : fin de la section.
    const l = headingLevel(b);
    if (level !== null && l !== null && l <= level) break;
  }
  return { start, end };
}

/** Vrai si un nœud (ou un descendant) satisfait le prédicat. */
export function someDescendant(node: JSONContent, test: (n: JSONContent) => boolean): boolean {
  if (test(node)) return true;
  return (node.content ?? []).some((c) => someDescendant(c, test));
}
