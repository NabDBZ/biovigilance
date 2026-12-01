/**
 * Manifeste complet de M4 : partie contractuelle (`m4Manifest` : permissions, règles, événements,
 * abonnements, indicateurs) + types d'entités de l'application (piste d'audit, PII).
 *
 * Classe de conservation : `M4_SUPPLY_RETENTION_NO_PURGE` (REQ-M4-071 : au moins le plus long
 * de « DLU + 1 an » et « 2 ans » ; aucune purge automatique dans M4, la purge relève de M7) —
 * inscrite au registre 04 §2 (ligne 167, INT-10 ; décision 2026-11-29-m4-routes-ajoutees).
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, EntityTypeDef, UUID } from '@biovigil/contracts';
import { m4Manifest } from '@biovigil/contracts/m4';

/** Classe de conservation des enregistrements de M4 (aucune purge automatique). */
export const M4_RETENTION_CLASS = 'M4_SUPPLY_RETENTION_NO_PURGE';

function entity(type: string, path: (id: UUID) => string, piiPaths: string[] = []): EntityTypeDef {
  return {
    module: 'm4',
    type,
    labelKey: `m4.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: M4_RETENTION_CLASS,
    urlPath: path,
    searchable: false,
  };
}

/** Types d'entités de M4. */
export const M4_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('complaint', (id) => `/supply/complaints/${id}`, [
    '$.reporterName',
    '$.reporterContact',
    '$.description',
  ]),
  entity('hha', (id) => `/supply/hha/${id}`),
  entity('recall', (id) => `/supply/recalls/${id}`),
  entity('recall_hc_report', (id) => `/supply/recalls/reports/${id}`),
  entity('recall_consignee', (id) => `/supply/recalls/consignees/${id}`),
  entity('mock_recall', (id) => `/supply/recalls/mock/${id}`),
  entity('shortage', (id) => `/supply/shortages/${id}`),
  entity('shortage_update', (id) => `/supply/shortages/updates/${id}`),
  entity('discontinuation', (id) => `/supply/discontinuations/${id}`),
  entity('authority_request', (id) => `/supply/authority-requests/${id}`),
  entity('rsd_incident', (id) => `/supply/rsd/incidents/${id}`),
  entity('rsd_threshold', (id) => `/supply/rsd/thresholds/${id}`),
  entity('rsd_count', (id) => `/supply/rsd/counts/${id}`),
  entity('rsd_monthly_report', (id) => `/supply/rsd/monthly/${id}`),
  entity('destruction', (id) => `/supply/rsd/destructions/${id}`),
  entity('rsd_register', (id) => `/supply/rsd/registers/${id}`),
  entity('no_sale_watch', (id) => `/supply/shortages/no-sale/${id}`),
  entity('return', (id) => `/supply/returns/${id}`),
  entity('written_order', (id) => `/supply/returns/orders/${id}`),
  entity('import_batch', (id) => `/supply/imports/${id}`),
];

/** Manifeste de M4 (validé au démarrage de l'API). */
export const M4_MANIFEST: BiovigilModuleManifest = {
  ...m4Manifest,
  entityTypes: [...M4_ENTITY_TYPES],
};
