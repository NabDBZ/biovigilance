/**
 * Manifeste applicatif de M3 : manifeste contractuel (`M3_MANIFEST`, M3-02) + types d'entités
 * propres à l'application (piste d'audit de la synthèse de période et du paquet de preuves).
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, EntityTypeDef, UUID } from '@biovigil/contracts';
import { M3_MANIFEST } from '@biovigil/contracts/m3';

function entity(type: string, path: (id: UUID) => string): EntityTypeDef {
  return {
    module: 'm3',
    type,
    labelKey: `m3.entities.${type}`,
    regulated: true,
    piiPaths: [],
    retentionClass: 'M3_LIT_RETENTION_25Y',
    urlPath: path,
    searchable: false,
  };
}

/** Types d'entités ajoutés par l'application. */
export const M3_APP_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('m3_period_summary', (id) => `/m3/period-summaries/${id}`),
  entity('m3_qc_sample', (id) => `/m3/qc/${id}`),
  entity('m3_evidence_package', (id) => `/m3/evidence/${id}`),
];

/** Manifeste complet de M3. */
export const M3_APP_MANIFEST: BiovigilModuleManifest = {
  ...M3_MANIFEST,
  entityTypes: [...M3_MANIFEST.entityTypes, ...M3_APP_ENTITY_TYPES],
};
