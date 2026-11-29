/**
 * Manifeste de M7 monté par l'API : manifeste des contrats (`M7_MANIFEST`, lot M7-04) plus les
 * types d'entités des enregistrements de qualité et de validation.
 *
 * Classe de conservation : le registre 04 §2 n'en fixe aucune pour ces enregistrements (QO 10
 * de la spec M7, QO-64). Valeur prudente : `M7_QUALITY_RECORDS_INDEFINITE`, conservation
 * indéterminée avec revue (« document non classé = conservation indéterminée », QO-64) ; à
 * remplacer par la classe que M0 inscrira (demande de contrat `2026-11-29-m7-vsr-version`).
 *
 * @packageDocumentation
 */
import type {
  BiovigilModuleManifest,
  EntityTypeDef,
  RetentionClassDef,
  UUID,
} from '@biovigil/contracts';
import { M7_ENTITY_TYPES, M7_MANIFEST as M7_CONTRACT_MANIFEST } from '@biovigil/contracts/m7';

/** Classe de conservation prudente des enregistrements de M7 (hors registre Loi 25). */
export const M7_QUALITY_RETENTION: RetentionClassDef = {
  code: 'M7_QUALITY_RECORDS_INDEFINITE',
  version: 1,
  titleKey: 'm7.retention.quality_records.title',
  legalBasis: 'interne (QO-64 : conservation indéterminée tant que la durée n’est pas fixée)',
  trigger: 'custom',
  durationYears: null,
  endAction: 'review',
};

function entity(type: string, path: (id: UUID) => string): EntityTypeDef {
  return {
    module: 'm7',
    type,
    labelKey: `m7.entities.${type}`,
    regulated: true,
    piiPaths: [],
    retentionClass: M7_QUALITY_RETENTION.code,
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

/**
 * Manifeste de M7 (validé au démarrage de l'API). Les permissions des contrats portent
 * `conditionalRoles` (◐ de la matrice §4), que le schéma strict `permissionDefSchema` du
 * chargeur de manifestes refuse : seule la forme du catalogue est déclarée ici ; les conditions
 * ABAC sont appliquées par les services de M7 (demande de contrat `2026-11-29-m7-vsr-version`).
 */
export const M7_API_MANIFEST: BiovigilModuleManifest = {
  ...M7_CONTRACT_MANIFEST,
  permissions: M7_CONTRACT_MANIFEST.permissions.map((p) => ({
    code: p.code,
    labelKey: p.labelKey,
    defaultRoles: [...p.defaultRoles],
  })),
  entityTypes: [...M7_ENTITY_TYPES, ...M7_LOCAL_ENTITY_TYPES],
  retentionClasses: [...(M7_CONTRACT_MANIFEST.retentionClasses ?? []), M7_QUALITY_RETENTION],
};
