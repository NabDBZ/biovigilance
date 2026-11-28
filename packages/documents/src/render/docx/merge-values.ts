/**
 * Résolution des champs fusionnés au rendu (M0 §5.2 `merge_snapshot`, §10.2).
 *
 * Une version figée (`in_review` et au-delà) se rend **uniquement** avec les valeurs de son
 * instantané : un champ absent ou vide est une erreur (il aurait dû bloquer la soumission).
 * Un brouillon se rend avec l'instantané provisoire s'il existe, sinon avec la valeur de repli du
 * nœud, sinon avec un repère visible `[clé]`.
 *
 * @packageDocumentation
 */
import { BiovigilError, type DocumentVersionStatus, type EntityRef } from '@biovigil/contracts';

/** Entrée de `document_versions.merge_snapshot` : `{key: {value, sourceRef, resolvedAt}}`. */
export interface MergeSnapshotEntry {
  value: string | null;
  sourceRef?: EntityRef;
  resolvedAt?: string;
}

/** Instantané des champs fusionnés d'une version. */
export type MergeSnapshot = Readonly<Record<string, MergeSnapshotEntry>>;

/** États dont le contenu et les champs fusionnés sont figés. */
export const FROZEN_STATUSES: readonly DocumentVersionStatus[] = [
  'in_review',
  'approved',
  'signed',
  'submitted',
  'superseded',
  'obsolete',
];

/** Vrai si la version est figée (champs résolus depuis l'instantané seulement). */
export function isFrozen(status: DocumentVersionStatus): boolean {
  return FROZEN_STATUSES.includes(status);
}

/** Valeur rendue d'un champ ; `placeholder` signale un repère `[clé]` (brouillon seulement). */
export interface ResolvedMergeValue {
  text: string;
  placeholder: boolean;
}

/** Résout la valeur d'un champ fusionné pour le rendu. */
export function resolveMergeValue(
  key: string,
  fallback: string | null | undefined,
  snapshot: MergeSnapshot | undefined,
  status: DocumentVersionStatus,
): ResolvedMergeValue {
  const entry = snapshot?.[key];
  const value = entry?.value;
  if (typeof value === 'string' && value.length > 0) return { text: value, placeholder: false };
  if (isFrozen(status)) {
    throw new BiovigilError('INVALID_STATE', 'core.documents.errors.unresolvedMergeField', {
      key,
      status,
    });
  }
  if (typeof fallback === 'string' && fallback.length > 0) {
    return { text: fallback, placeholder: false };
  }
  return { text: `[${key}]`, placeholder: true };
}
