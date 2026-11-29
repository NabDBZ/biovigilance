/**
 * Mode d'édition selon l'état de la version (M0 §3.2) : seul un brouillon est modifiable ; une
 * version en revue est figée et une version signée est verrouillée (lecture seule).
 *
 * @packageDocumentation
 */
import type { DocumentVersionStatus } from '@biovigil/contracts';

/** Vrai si le contenu d'une version dans cet état peut être modifié. */
export function isEditableStatus(status: DocumentVersionStatus): boolean {
  return status === 'draft';
}

/** Vrai si les champs fusionnés doivent être lus dans l'instantané figé (`merge_snapshot`). */
export function usesFrozenMergeValues(status: DocumentVersionStatus): boolean {
  return status !== 'draft';
}
