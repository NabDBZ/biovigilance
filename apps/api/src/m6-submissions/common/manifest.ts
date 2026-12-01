/**
 * Manifeste complet de M6 : partie contractuelle (`M6_CONTRACT_MANIFEST` : permissions, règles,
 * événements, abonnements, tâches) + types d'entités de l'application (piste d'audit).
 *
 * Classe de conservation : `M6_TRANSMISSION_RETENTION_25Y` (REQ-M6-036, 25 ans) — absente du
 * registre 04 §2 (décision « m6-registres » : à rédiger par M6-01) ; demande de contrat
 * `docs/contract-requests/2026-11-29-m6-conservation-25-ans.md`.
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, EntityTypeDef, UUID } from '@biovigil/contracts';
import { M6_CONTRACT_MANIFEST } from '@biovigil/contracts/m6';

/** Classe de conservation des enregistrements de transmission (25 ans, REQ-M6-036). */
export const M6_RETENTION_CLASS = 'M6_TRANSMISSION_RETENTION_25Y';

function entity(type: string, path: (id: UUID) => string, piiPaths: string[] = []): EntityTypeDef {
  return {
    module: 'm6',
    type,
    labelKey: `m6.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: M6_RETENTION_CLASS,
    urlPath: path,
    searchable: false,
  };
}

/** Types d'entités de M6 (aucune PII de patient ; coordonnées des contacts : PII professionnelles). */
export const M6_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('submission', (id) => `/submissions/${id}`),
  entity('submission_package', (id) => `/submissions/packages/${id}`),
  entity('transmission', (id) => `/submissions/transmissions/${id}`),
  entity('acknowledgement', (id) => `/submissions/acknowledgements/${id}`),
  entity('delivery_proof', (id) => `/submissions/proofs/${id}`),
  entity('external_enrollment', (id) => `/submissions/enrollments/${id}`),
  entity('channel_config', (id) => `/submissions/channels/${id}`),
  entity('certificate', (id) => `/submissions/certificates/${id}`),
  entity('dossier', (id) => `/submissions/dossiers/${id}`),
  entity('company_profile', () => `/submissions/profile`),
  entity('dossier_id_request', (id) => `/submissions/dossiers?request=${id}`),
  entity('validation_finding', (id) => `/submissions/packages?finding=${id}`),
  entity('channel_outage', (id) => `/submissions/outages?id=${id}`),
  entity('reconciliation', (id) => `/submissions/reconciliation?id=${id}`),
  entity('transmission_journal', () => `/submissions/transmissions`),
  entity('rep_version', (id) => `/submissions/profile?repVersion=${id}`),
  entity('regulatory_contact', (id) => `/submissions/profile/contacts/${id}`, [
    'fullName',
    'email',
    'phone',
    'fax',
  ]),
];

/** Manifeste de M6 (validé au démarrage de l'API). */
export const M6_MANIFEST: BiovigilModuleManifest = {
  ...M6_CONTRACT_MANIFEST,
  entityTypes: [...M6_ENTITY_TYPES],
};
