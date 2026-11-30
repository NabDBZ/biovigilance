/**
 * Manifeste de M7 (M0 §7.1.2) : permissions, types d'entités, règles d'échéance, classe de
 * conservation, événements publiés (6 préfixes), abonnements (colonnes 3 et 4 du registre
 * 04 §3.3 : M7 lit les événements des autres modules pour ses indicateurs et ses déclencheurs)
 * et indicateurs de configuration (INT-15).
 *
 * Les barrières `M7_RELEASE_GATE` et `M7_EFVP_BEFORE_GO_LIVE` ne sont pas des règles du moteur
 * (statut `barrier` du registre) : elles sont contrôlées par `GET /releases/{id}/gate`.
 *
 * @packageDocumentation
 */
import type { UUID } from '../common.js';
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type EventSubscriptionDef,
} from '../manifest.js';
import type { TaskTypeDef } from '../tasks.js';
import { M7_EVENTS } from '../events/m7/index.js';
import { M7_DEADLINE_RULES, M7_RETENTION_CLASSES } from '../deadlines/m7.js';
import { M7_FEATURE_FLAGS, M7_PERMISSIONS } from './permissions.js';

/** Plage de version des contrats attendue par M7. */
export const M7_CONTRACTS_VERSION = '^0.3.0';

/**
 * Classe de conservation des enregistrements de qualité et de validation : **aucune classe
 * générale M7 n'est inscrite au registre 04 §2** (QO 10 de la spec M7). Seul le registre des
 * incidents a une classe (`M7_INCIDENT_REGISTER_RETENTION`) ; les autres types d'entités seront
 * déclarés avec la classe que M0 inscrira.
 */
function entity(
  type: string,
  path: (id: UUID) => string,
  piiPaths: string[],
  retentionClass: string,
): EntityTypeDef {
  return {
    module: 'm7',
    type,
    labelKey: `m7.entities.${type}`,
    regulated: true,
    piiPaths,
    retentionClass,
    urlPath: path,
    searchable: false,
  };
}

/** Types d'entités de M7 déclarés (ceux dont la classe de conservation existe au registre). */
export const M7_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity(
    'm7_privacy_incident',
    (id) => `/m7/privacy/incidents/${id}`,
    ['$.infoDescription', '$.circumstances', '$.riskAssessment', '$.measures'],
    'M7_INCIDENT_REGISTER_RETENTION',
  ),
];

/** Chemins PII des autres entités de M7 (déclarées avec leur classe de conservation, à venir). */
export const M7_PII_PATHS = {
  m7_inspection_event: ['$.inspectors[*].name', '$.inspectors[*].title'],
} as const;

/** Abonnements de M7 (lecture seule : indicateurs, déclencheurs). */
export const M7_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  // §8 de la spec M7 (colonne 3) : 13
  {
    consumer: 'm7.core_audit_chain_verification_failed',
    event: 'core.audit.chain_verification_failed',
  },
  { consumer: 'm7.core_deadline_met', event: 'core.deadline.met' },
  { consumer: 'm7.core_deadline_missed', event: 'core.deadline.missed' },
  {
    consumer: 'm7.core_document_version_status_changed',
    event: 'core.document_version.status_changed',
  },
  { consumer: 'm7.core_user_role_granted', event: 'core.user.role_granted' },
  { consumer: 'm7.core_user_role_revoked', event: 'core.user.role_revoked' },
  { consumer: 'm7.icsr_case_submitted', event: 'icsr.case.submitted' },
  { consumer: 'm7.icsr_message_rejected', event: 'icsr.message.rejected' },
  { consumer: 'm7.literature_run_completed', event: 'literature.run.completed' },
  { consumer: 'm7.safety_foreign_action_notified', event: 'safety.foreign_action.notified' },
  {
    consumer: 'm7.submission_channel_outage_declared',
    event: 'submission.channel.outage_declared',
  },
  { consumer: 'm7.submission_receipt_confirmed', event: 'submission.receipt.confirmed' },
  {
    consumer: 'm7.supply_rsd_monthly_report_submitted',
    event: 'supply.rsd_monthly_report.submitted',
  },
  // Annoncés par l'émetteur (colonne 4), ajoutés par M7-04 : 56
  { consumer: 'm7.core_audit_chain_verified', event: 'core.audit.chain_verified' },
  { consumer: 'm7.core_config_changed', event: 'core.config.changed' },
  { consumer: 'm7.core_deadline_escalated', event: 'core.deadline.escalated' },
  { consumer: 'm7.core_deadline_superseded', event: 'core.deadline.superseded' },
  { consumer: 'm7.core_deadline_waived', event: 'core.deadline.waived' },
  { consumer: 'm7.core_document_legal_hold_changed', event: 'core.document.legal_hold_changed' },
  { consumer: 'm7.core_export_generated', event: 'core.export.generated' },
  { consumer: 'm7.core_import_batch_completed', event: 'core.import.batch_completed' },
  { consumer: 'm7.core_inspection_closed', event: 'core.inspection.closed' },
  { consumer: 'm7.core_inspection_opened', event: 'core.inspection.opened' },
  { consumer: 'm7.core_retention_disposal_executed', event: 'core.retention.disposal_executed' },
  {
    consumer: 'm7.core_security_privacy_incident_suspected',
    event: 'core.security.privacy_incident_suspected',
  },
  { consumer: 'm7.core_system_incident_detected', event: 'core.system.incident_detected' },
  {
    consumer: 'm7.core_user_esign_declaration_accepted',
    event: 'core.user.esign_declaration_accepted',
  },
  { consumer: 'm7.core_user_provisioned', event: 'core.user.provisioned' },
  { consumer: 'm7.core_user_role_requested', event: 'core.user.role_requested' },
  {
    consumer: 'm7.homologation_authorization_status_changed',
    event: 'homologation.authorization.status_changed',
  },
  { consumer: 'm7.homologation_baseline_created', event: 'homologation.baseline.created' },
  { consumer: 'm7.homologation_baseline_frozen', event: 'homologation.baseline.frozen' },
  { consumer: 'm7.homologation_report_approved', event: 'homologation.report.approved' },
  { consumer: 'm7.homologation_report_distributed', event: 'homologation.report.distributed' },
  {
    consumer: 'm7.homologation_standard_clock_exceeded',
    event: 'homologation.standard_clock.exceeded',
  },
  { consumer: 'm7.icsr_case_status_changed', event: 'icsr.case.status_changed' },
  { consumer: 'm7.icsr_case_updated', event: 'icsr.case.updated' },
  { consumer: 'm7.icsr_case_version_created', event: 'icsr.case.version_created' },
  { consumer: 'm7.icsr_case_version_locked', event: 'icsr.case.version_locked' },
  { consumer: 'm7.icsr_intake_excluded', event: 'icsr.intake.excluded' },
  { consumer: 'm7.icsr_message_generated', event: 'icsr.message.generated' },
  { consumer: 'm7.icsr_message_submission_requested', event: 'icsr.message.submission_requested' },
  { consumer: 'm7.icsr_message_validated', event: 'icsr.message.validated' },
  { consumer: 'm7.icsr_message_validation_failed', event: 'icsr.message.validation_failed' },
  { consumer: 'm7.icsr_reconciliation_completed', event: 'icsr.reconciliation.completed' },
  { consumer: 'm7.literature_case_handed_off', event: 'literature.case.handed_off' },
  { consumer: 'm7.literature_strategy_approved', event: 'literature.strategy.approved' },
  { consumer: 'm7.regwatch_ingestion_completed', event: 'regwatch.ingestion.completed' },
  { consumer: 'm7.regwatch_ingestion_failed', event: 'regwatch.ingestion.failed' },
  { consumer: 'm7.regwatch_legacy_import_completed', event: 'regwatch.legacy_import.completed' },
  { consumer: 'm7.regwatch_regchange_assessed', event: 'regwatch.regchange.assessed' },
  { consumer: 'm7.regwatch_regchange_closed', event: 'regwatch.regchange.closed' },
  { consumer: 'm7.regwatch_regchange_detected', event: 'regwatch.regchange.detected' },
  { consumer: 'm7.regwatch_search_recorded', event: 'regwatch.search.recorded' },
  { consumer: 'm7.safety_foreign_watch_completed', event: 'safety.foreign_watch.completed' },
  { consumer: 'm7.safety_report_compiled', event: 'safety.report.compiled' },
  { consumer: 'm7.safety_report_finalized', event: 'safety.report.finalized' },
  {
    consumer: 'm7.safety_report_submission_requested',
    event: 'safety.report.submission_requested',
  },
  { consumer: 'm7.safety_signal_closed', event: 'safety.signal.closed' },
  { consumer: 'm7.safety_signal_reopened', event: 'safety.signal.reopened' },
  {
    consumer: 'm7.safety_significant_change_notified',
    event: 'safety.significant_change.notified',
  },
  { consumer: 'm7.supply_complaint_closed', event: 'supply.complaint.closed' },
  { consumer: 'm7.supply_recall_closed', event: 'supply.recall.closed' },
  { consumer: 'm7.supply_recall_ended', event: 'supply.recall.ended' },
  { consumer: 'm7.supply_recall_hc_report_prepared', event: 'supply.recall.hc_report_prepared' },
  { consumer: 'm7.supply_recall_launched', event: 'supply.recall.launched' },
  { consumer: 'm7.supply_rsd_incident_closed', event: 'supply.rsd_incident.closed' },
  { consumer: 'm7.supply_rsd_incident_detected', event: 'supply.rsd_incident.detected' },
  { consumer: 'm7.supply_rsd_incident_reported', event: 'supply.rsd_incident.reported' },
  // Traçabilité de M8 (annoncés par M8, DC-M8-01, 2026-11-29) : 7
  { consumer: 'm7.stats_export_generated', event: 'stats.export.generated' },
  { consumer: 'm7.stats_snapshot_frozen', event: 'stats.snapshot.frozen' },
  { consumer: 'm7.stats_snapshot_signed', event: 'stats.snapshot.signed' },
  { consumer: 'm7.stats_snapshot_superseded', event: 'stats.snapshot.superseded' },
  { consumer: 'm7.stats_exec_report_approved', event: 'stats.exec_report.approved' },
  { consumer: 'm7.stats_exec_report_distributed', event: 'stats.exec_report.distributed' },
  {
    consumer: 'm7.stats_metric_definition_approved',
    event: 'stats.metric_definition.approved',
  },
];

function task(code: string, defaultRole: string): TaskTypeDef {
  return {
    code: `m7.${code}`,
    module: 'm7',
    titleKey: `m7.tasks.${code}`,
    defaultRole,
    requiresOutcome: true,
  };
}

/** Types de tâches créés par M7. */
export const M7_TASK_TYPES: readonly TaskTypeDef[] = [
  task('deviation_from_missed_deadline', 'qa'),
  task('access_review', 'admin_system'),
  task('restore_test', 'admin_system'),
  task('inspector_request', 'pv_head'),
  task('privacy_incident_assess', 'privacy_officer'),
  task('continuity_activation_proposal', 'qa'),
];

/** Manifeste de M7. */
export const M7_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm7',
  contractsVersion: M7_CONTRACTS_VERSION,
  permissions: [...M7_PERMISSIONS],
  entityTypes: [...M7_ENTITY_TYPES],
  deadlineRules: [...M7_DEADLINE_RULES],
  events: [...M7_EVENTS],
  subscriptions: [...M7_SUBSCRIPTIONS],
  retentionClasses: [...M7_RETENTION_CLASSES],
  taskTypes: [...M7_TASK_TYPES],
  featureFlags: [...M7_FEATURE_FLAGS],
  navigation: [
    {
      key: 'm7.validation',
      labelKey: 'm7.nav.validation',
      href: '/m7/validation',
      requiredPermission: 'm7.validation.read',
      order: 10,
    },
    {
      key: 'm7.quality',
      labelKey: 'm7.nav.quality',
      href: '/m7/quality',
      requiredPermission: 'm7.validation.read',
      order: 20,
    },
    {
      key: 'm7.privacy',
      labelKey: 'm7.nav.privacy',
      href: '/m7/privacy',
      requiredPermission: 'm7.privacy_incident.read',
      order: 30,
    },
  ],
});
