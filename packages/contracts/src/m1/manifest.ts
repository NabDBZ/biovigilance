/**
 * Manifeste de M1 (M0 §7.1.2) : permissions, types d'entités, règles d'échéance, classes de
 * conservation, événements publiés, abonnements (« déclaration des deux côtés »,
 * `04_registres_transverses.md` §3.2, règle 3) et indicateurs de configuration (INT-15).
 *
 * Abonnements : ceux du §8 de la spec M1 (colonne 3 du registre 04 §3.3) **et** ceux que les
 * émetteurs annoncent pour M1 (colonne 4), ajoutés par le lot M1-01.
 *
 * @packageDocumentation
 */
import type { UUID } from '../common.js';
import type { NotificationTemplateDef } from '../notifications.js';
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type EventSubscriptionDef,
} from '../manifest.js';
import { M1_EVENTS } from '../events/m1/index.js';
import { M1_DEADLINE_RULES, M1_RETENTION_CLASSES } from '../deadlines/m1.js';
import { M1_FEATURE_FLAGS, M1_PERMISSIONS } from './permissions.js';

/** Plage de version des contrats attendue par M1. */
export const M1_CONTRACTS_VERSION = '^0.3.0';

const RETENTION = 'M1_HC_CASE_RETENTION_25Y';

function entity(
  type: string,
  path: (id: UUID) => string,
  piiPaths: string[],
  searchable: boolean,
): EntityTypeDef {
  return {
    module: 'm1',
    type,
    labelKey: `m1.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass: RETENTION,
    urlPath: path,
    searchable,
  };
}

/** Types d'entités de M1 (champs PII : chiffrés, masqués, exclus de l'index et des journaux). */
export const M1_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('icsr_intake', (id) => `/pv/intake/${id}`, ['$.summaryFree'], true),
  entity('icsr_case', (id) => `/pv/cases/${id}`, [], true),
  entity(
    'icsr_case_version',
    (id) => `/pv/cases/versions/${id}`,
    [
      '$.reporters[*].title',
      '$.reporters[*].givenName',
      '$.reporters[*].familyName',
      '$.reporters[*].street',
      '$.reporters[*].postcode',
      '$.reporters[*].phone',
      '$.reporters[*].email',
      '$.patient.initials',
      '$.patient.recordNumbers',
      '$.patient.birthDate',
      '$.patient.lastMenstrualDate',
      '$.patient.deathDate',
      '$.patient.parent',
    ],
    false,
  ),
  entity('icsr_e2b_message', (id) => `/pv/messages/${id}`, [], false),
  entity('icsr_e2b_ack', (id) => `/pv/acks/${id}`, [], false),
  entity('icsr_follow_up_request', (id) => `/pv/follow-ups/${id}`, [], false),
  entity('icsr_degraded_episode', () => '/pv/fallback', [], false),
  entity('icsr_export', () => '/pv/cases', [], false),
  entity('icsr_duplicate_candidate', (id) => `/pv/duplicates/${id}`, [], false),
  entity('icsr_partner_exchange', (id) => `/pv/partners/exchanges/${id}`, [], false),
  entity('icsr_partner_reconciliation', (id) => `/pv/partners/reconciliations/${id}`, [], false),
  entity('icsr_sdea_terms', (id) => `/pv/partners/terms/${id}`, [], false),
  entity('icsr_reference_safety_info', (id) => `/pv/rsi/${id}`, [], true),
  entity('meddra_version', (id) => `/pv/settings/meddra/${id}`, [], false),
];

/**
 * Abonnements de M1. Les 10 premiers figurent au §8 de la spec (colonne 3 du registre) ; les 7
 * suivants sont annoncés par l'émetteur (colonne 4) et ajoutés ici (M1-01).
 */
export const M1_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  // §8 de la spec M1 (colonne 3)
  { consumer: 'm1.deadline_missed_deviation', event: 'core.deadline.missed' },
  { consumer: 'm1.deadline_reminder_notify', event: 'core.deadline.reminder_sent' },
  { consumer: 'm1.product_cache_refresh', event: 'core.referential.updated' },
  { consumer: 'm1.rsi_update_task', event: 'homologation.labelling.updated' },
  { consumer: 'm1.cv_extract_import', event: 'regwatch.cv_extract.loaded' },
  { consumer: 'm1.e2b_ack_reconciliation', event: 'submission.e2b.ack_received' },
  { consumer: 'm1.transmission_failed_task', event: 'submission.transmission.failed' },
  { consumer: 'm1.transmission_sent', event: 'submission.transmission.sent' },
  // Décision 2026-11-29b : `met` sur l'ACK E2B ou la réception confirmée (idempotent, INT-03).
  { consumer: 'm1.receipt_confirmed', event: 'submission.receipt.confirmed' },
  { consumer: 'm1.quality_complaint_intake', event: 'supply.complaint.adverse_event_detected' },
  { consumer: 'm1.rsd_incident_ack', event: 'supply.rsd_incident.detected' },
  // Annoncés par l'émetteur (colonne 4), ajoutés par M1-01
  { consumer: 'm1.rsi_document_status', event: 'core.document_version.status_changed' },
  { consumer: 'm1.signature_applied', event: 'core.signature.applied' },
  { consumer: 'm1.authorization_cache_refresh', event: 'homologation.authorization.issued' },
  { consumer: 'm1.recall_case_review', event: 'regwatch.recall.detected' },
  { consumer: 'm1.regchange_detected', event: 'regwatch.regchange.detected' },
  { consumer: 'm1.regchange_assessed', event: 'regwatch.regchange.assessed' },
  { consumer: 'm1.regchange_closed', event: 'regwatch.regchange.closed' },
];

/**
 * Gabarits de notification de M1. `m1.m4_safety_alert` : repli de l'alerte à M4 (INT-05, REQ-M1-041,
 * M4 n'accuse pas réception) ; les paramètres ne portent aucune PII.
 */
export const M1_NOTIFICATION_TEMPLATES: NotificationTemplateDef[] = [
  {
    code: 'm1.m4_safety_alert',
    module: 'm1',
    channels: ['in_app', 'email'],
    params: { reference: 'ref', situation: 'enum', receivedAt: 'date' },
    subjectKey: 'm1.notifications.m4_safety_alert.subject',
    bodyKey: 'm1.notifications.m4_safety_alert.body',
  },
];

/** Manifeste de M1. */
export const M1_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm1',
  contractsVersion: M1_CONTRACTS_VERSION,
  permissions: [...M1_PERMISSIONS],
  entityTypes: [...M1_ENTITY_TYPES],
  deadlineRules: [...M1_DEADLINE_RULES],
  events: [...M1_EVENTS],
  subscriptions: [...M1_SUBSCRIPTIONS],
  retentionClasses: [...M1_RETENTION_CLASSES],
  featureFlags: [...M1_FEATURE_FLAGS],
  notificationTemplates: [...M1_NOTIFICATION_TEMPLATES],
  navigation: [
    {
      key: 'm1.intake',
      labelKey: 'm1.nav.intake',
      href: '/pv/intake',
      requiredPermission: 'm1.intake.read',
      order: 10,
    },
    {
      key: 'm1.cases',
      labelKey: 'm1.nav.cases',
      href: '/pv/cases',
      requiredPermission: 'm1.case.read',
      order: 20,
    },
    {
      key: 'm1.dashboard',
      labelKey: 'm1.nav.dashboard',
      href: '/pv/dashboard',
      requiredPermission: 'm1.dashboard.read',
      order: 30,
    },
  ],
});
