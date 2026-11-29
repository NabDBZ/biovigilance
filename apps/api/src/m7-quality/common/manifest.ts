/**
 * Manifeste de M7 monté par l'API : manifeste des contrats (`M7_MANIFEST`, lot M7-04) plus les
 * types d'entités des enregistrements de qualité et de validation, rattachés à la classe de
 * conservation `M7_QUALITY_RECORDS_INDEFINITE` (registre 04 §2, ligne 166 ; DECISIONS_2026-11-29b,
 * QO-64). Les permissions portent `conditionalRoles` (◐ de la matrice §4), accepté par
 * `permissionDefSchema` ; les conditions ABAC sont appliquées par les services de M7.
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, EntityTypeDef, UUID } from '@biovigil/contracts';
import { M7_ENTITY_TYPES, M7_MANIFEST as M7_CONTRACT_MANIFEST } from '@biovigil/contracts/m7';

/** Code de la classe de conservation des enregistrements de qualité et de validation. */
export const M7_QUALITY_RETENTION_CODE = 'M7_QUALITY_RECORDS_INDEFINITE';

function entity(type: string, path: (id: UUID) => string, piiPaths: string[] = []): EntityTypeDef {
  return {
    module: 'm7',
    type,
    labelKey: `m7.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: M7_QUALITY_RETENTION_CODE,
    urlPath: path,
    searchable: false,
  };
}

/** Types d'entités des enregistrements de validation et de qualité. */
export const M7_LOCAL_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('requirement_registry', () => '/quality/validation/requirements'),
  entity('test_registry', () => '/quality/validation/matrix'),
  entity('release', (id) => `/quality/validation/releases/${id}`),
  entity('traceability_snapshot', (id) => `/quality/validation/matrix/${id}`),
  entity('connector_qualification', (id) => `/quality/validation/connectors/${id}`),
];

/** Manifeste de M7 (validé au démarrage de l'API). */
export const M7_API_MANIFEST: BiovigilModuleManifest = {
  ...M7_CONTRACT_MANIFEST,
  entityTypes: [...M7_ENTITY_TYPES, ...M7_LOCAL_ENTITY_TYPES],
};
