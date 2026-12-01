/**
 * Manifeste de M4 (M0 §7.1.2) : permissions, règles d'échéance, événements publiés `supply.*`
 * et abonnements aux événements des autres modules (04 §3.2, règle 3 : déclaration des deux
 * côtés).
 *
 * Les types d'entités (`entityTypes`, avec chemins PII et classes de conservation) sont déclarés
 * par les lots de domaine (M4-05 et suivants). Classe de conservation : `M4_SUPPLY_RETENTION_NO_PURGE`
 * (registre 04 §2, ligne 167 ; INT-10).
 *
 * @packageDocumentation
 */
import { defineManifest, type EventSubscriptionDef } from '../manifest.js';
import type { TaskTypeDef } from '../tasks.js';
import { M4_DEADLINE_RULES, M4_RETENTION_CLASSES } from '../deadlines/m4.js';
import { SUPPLY_EVENTS } from '../events/m4/index.js';
import { M4_FEATURE_FLAGS } from './flags.js';
import { M4_PERMISSIONS } from './permissions.js';

const sub = (consumer: string, event: string): EventSubscriptionDef => ({
  consumer: `m4.${consumer}`,
  event,
});

/**
 * Abonnements déclarés au §8 de M4 (« Consommés ») ; colonne 3 du registre 04 §3.3.
 * `icsr.case.special_situation_flagged` porte INT-05 (incident RSD `undetermined` immédiat).
 */
export const M4_SUBSCRIPTIONS_DECLARED: readonly EventSubscriptionDef[] = [
  sub('complaint_case_link', 'icsr.case.created'),
  sub('rsd_incident_from_icsr', 'icsr.case.special_situation_flagged'),
  sub('complaint_from_icsr', 'icsr.case.quality_issue_flagged'),
  sub('shortage_posting_check', 'regwatch.shortage.detected'),
  sub('recall_posting_check', 'regwatch.recall.detected'),
  sub('submission_sent', 'submission.transmission.sent'),
  sub('submission_receipt', 'submission.receipt.confirmed'),
  sub('submission_failed', 'submission.transmission.failed'),
  sub('deadline_missed_deviation', 'core.deadline.missed'),
  sub('din_status_watch', 'core.presentation.din_status_changed'),
  sub('rsd_licence_final_report', 'homologation.authorization.status_changed'),
  sub('hha_from_foreign_action', 'safety.foreign_action.triaged'),
];

/**
 * Abonnements ajoutés par M4-00 : consommateur M4 annoncé par l'émetteur seulement (colonne 4 du
 * registre 04 §3.3). L'effet dans M4 est à préciser au §8 de la spec (demande de contrat
 * `2026-11-28-m4-abonnements.md`).
 */
export const M4_SUBSCRIPTIONS_ANNOUNCED: readonly EventSubscriptionDef[] = [
  sub('document_status_sync', 'core.document_version.status_changed'),
  sub('rsd_designation_sync', 'core.person.regulatory_role_changed'),
  sub('referential_sync', 'core.referential.updated'),
  sub('signature_applied', 'core.signature.applied'),
  sub('role_change_watch', 'core.user.role_granted'),
  sub('role_change_watch', 'core.user.role_requested'),
  sub('role_change_watch', 'core.user.role_revoked'),
  sub('authorization_issued_sync', 'homologation.authorization.issued'),
  sub('external_product_watch', 'regwatch.external_product.changed'),
  sub('regchange_watch', 'regwatch.regchange.detected'),
  sub('regchange_watch', 'regwatch.regchange.assessed'),
  sub('regchange_watch', 'regwatch.regchange.closed'),
  sub('risk_communication_watch', 'safety.risk_communication.disseminated'),
  sub('signal_decision_watch', 'safety.signal.decided'),
];

/** Tous les abonnements de M4 (26). */
export const M4_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  ...M4_SUBSCRIPTIONS_DECLARED,
  ...M4_SUBSCRIPTIONS_ANNOUNCED,
];

/** Types de tâches de M4 (tâches de M0 créées par M4). */
export const M4_TASK_TYPES: readonly TaskTypeDef[] = [
  {
    /** Relance d'un destinataire de rappel sans accusé (REQ-M4-009 ; aucun envoi réel). */
    code: 'm4.recall.follow_up',
    module: 'm4',
    titleKey: 'm4.tasks.recall_follow_up',
    defaultRole: 'qa',
    requiresOutcome: true,
  },
  {
    /** Avis aux clients (grossistes, CAG) d'une pénurie, cessation ou rappel (REQ-M4-035). */
    code: 'm4.stakeholder.notify',
    module: 'm4',
    titleKey: 'm4.tasks.stakeholder_notify',
    defaultRole: 'regulatory_affairs',
    requiresOutcome: true,
  },
];

/** Manifeste de M4. */
export const m4Manifest = defineManifest({
  module: 'm4',
  contractsVersion: '^0.3.0',
  permissions: [...M4_PERMISSIONS],
  entityTypes: [],
  deadlineRules: [...M4_DEADLINE_RULES],
  retentionClasses: [...M4_RETENTION_CLASSES],
  events: [...SUPPLY_EVENTS],
  subscriptions: [...M4_SUBSCRIPTIONS],
  featureFlags: [...M4_FEATURE_FLAGS],
  taskTypes: [...M4_TASK_TYPES],
});
