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
  entity('system', (id) => `/quality/validation/systems/${id}`),
  entity('risk_assessment', (id) => `/quality/validation/risks/${id}`),
  entity('test_execution', (id) => `/quality/validation/manual-tests/${id}`),
  entity('change_request', (id) => `/quality/changes/${id}`),
  entity('deviation', (id) => `/quality/deviations/${id}`),
  entity('capa', (id) => `/quality/capa/${id}`),
  entity('sop', (id) => `/quality/sops/${id}`),
  entity('training_matrix', () => '/quality/training/matrix'),
  entity('training_assignment', (id) => `/quality/training/${id}`),
  entity('qualification', (id) => `/quality/people/${id}`),
  entity('supplier', (id) => `/quality/suppliers/${id}`),
  entity('audit', (id) => `/quality/audits/${id}`),
  entity('audit_finding', (id) => `/quality/audits/findings/${id}`),
  entity('periodic_review', (id) => `/quality/reviews/${id}`),
  entity('audit_trail_review', (id) => `/quality/reviews/${id}`),
  entity('access_review', (id) => `/quality/reviews/${id}`),
  entity('restore_test', (id) => `/quality/reviews/${id}`),
  entity('inspection', (id) => `/quality/inspections/${id}`, [
    '$.inspectors[*].name',
    '$.inspectors[*].title',
  ]),
  entity('inspector_request', (id) => `/quality/inspections/requests/${id}`),
  entity('inspection_observation', (id) => `/quality/inspections/observations/${id}`),
  entity('inspector_session', (id) => `/quality/inspections/sessions/${id}`),
  entity('efvp', (id) => `/quality/privacy/efvp/${id}`),
  entity('cross_border_transfer', (id) => `/quality/privacy/transfers/${id}`),
  entity('privacy_notice', (id) => `/quality/privacy/notices/${id}`),
  entity('continuity_activation', (id) => `/quality/continuity/${id}`),
  entity('retro_entry', (id) => `/quality/continuity/retro/${id}`),
  entity('continuity_test', (id) => `/quality/continuity/tests/${id}`),
  entity('guidance_watch', (id) => `/quality/watch/${id}`),
];

/** Manifeste de M7 (validé au démarrage de l'API). */
export const M7_API_MANIFEST: BiovigilModuleManifest = {
  ...M7_CONTRACT_MANIFEST,
  entityTypes: [...M7_ENTITY_TYPES, ...M7_LOCAL_ENTITY_TYPES],
};
