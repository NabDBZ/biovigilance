/**
 * Manifeste de M5 côté API : manifeste contractuel (`M5_MANIFEST`) complété des types d'entités
 * auditées. Aucune classe de conservation M5 n'est inscrite au registre 04 §2 (question ouverte de
 * M5-02) : la classe locale {@link M5_RETENTION_CLASS} est utilisée en attendant (comme M6).
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, EntityTypeDef, UUID } from '@biovigil/contracts';
import { M5_MANIFEST, M5_PII_PATHS } from '@biovigil/contracts/m5';

/** Classe de conservation des enregistrements de M5 (à inscrire au registre par M0). */
export const M5_RETENTION_CLASS = 'M5_REGULATORY_RECORD';

function entity(type: string, urlPath: string, piiPaths: string[] = []): EntityTypeDef {
  return {
    module: 'm5',
    type,
    labelKey: `m5.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: M5_RETENTION_CLASS,
    urlPath: (id: UUID) => `/m5/${urlPath}/${id}`,
    searchable: false,
  };
}

/** Types d'entités de M5. */
export const M5_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('authorization', 'authorizations'),
  entity('fee_schedule', 'reference/fees'),
  entity('service_standard', 'reference/standards'),
  entity('baseline', 'timeline/baselines'),
  entity('milestone', 'timeline/milestones'),
  entity('licensor_deal', 'licensors', [...M5_PII_PATHS.m5_licensor_deal]),
  entity('source', 'sources'),
  entity('ingestion_run', 'sources/runs'),
  entity('watchlist_entry', 'watch/watchlist'),
  entity('alert', 'watch/alerts'),
  entity('regulatory_item', 'regulatory'),
  entity('reference_fact', 'reference/facts'),
  entity('authority_question', 'regulatory/questions'),
  entity('search', 'searches'),
  entity('legacy_import', 'import'),
  entity('npv_run', 'reporting/npv'),
  entity('kpi_snapshot', 'reporting/kpis'),
  entity('monthly_report', 'reporting/reports'),
];

/** Manifeste de M5 (validé au démarrage de l'API). */
export const M5_API_MANIFEST: BiovigilModuleManifest = {
  ...M5_MANIFEST,
  // Le schéma strict `permissionDefSchema` refuse `conditionalRoles` (porté par les contrats M5) :
  // les conditions ABAC sont appliquées par les services (demande de contrat 2026-11-29-m5-api-d6).
  permissions: M5_MANIFEST.permissions.map((p) => ({
    code: p.code,
    labelKey: p.labelKey,
    defaultRoles: [...(p as { defaultRoles: string[] }).defaultRoles],
  })),
  entityTypes: [...M5_ENTITY_TYPES],
};
