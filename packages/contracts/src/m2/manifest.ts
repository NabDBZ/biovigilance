/**
 * Manifeste de M2 (M0 §7.1.2) : permissions, types d'entités, règles d'échéance, classe de
 * conservation, événements publiés, abonnements (« déclaration des deux côtés »,
 * `04_registres_transverses.md` §3.2, règle 3) et indicateurs de configuration (INT-15).
 *
 * Abonnements : ceux du §8 de la spec M2 (colonne 3 du registre 04 §3.3) **et** ceux que les
 * émetteurs annoncent pour M2 (colonne 4), ajoutés par le lot M2-02 (28 événements).
 *
 * @packageDocumentation
 */
import type { UUID } from '../common.js';
import type { TaskTypeDef } from '../tasks.js';
import {
  defineManifest,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type EventSubscriptionDef,
} from '../manifest.js';
import { M2_EVENTS } from '../events/m2.js';
import { M2_DEADLINE_RULES, M2_RETENTION_CLASSES } from '../deadlines/m2.js';
import { M2_FEATURE_FLAGS, M2_PERMISSIONS } from './permissions.js';
import { AI_DRAFT_PERMISSIONS, AI_DRAFT_TASK_TYPES } from '../ai/permissions.js';
import { AI_FEATURE_FLAGS, AI_SETTINGS } from '../ai/config.js';
import { AI_SOURCE_ENTITY_TYPES } from '../ai/sources.js';
import { AI_DRAFT_ENTITY_TYPES } from '../ai/drafting-api.js';
import { AI_REVIEW_ENTITY_TYPES } from '../ai/review-api.js';

/** Plage de version des contrats attendue par M2. */
export const M2_CONTRACTS_VERSION = '^0.3.0';

function entity(type: string, path: (id: UUID) => string, searchable = true): EntityTypeDef {
  return {
    module: 'm2',
    type,
    labelKey: `m2.entities.${type}`,
    regulated: true,
    /** M2 ne stocke aucune PII (§5). */
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: path,
    searchable,
  };
}

/** Types d'entités de M2. */
export const M2_ENTITY_TYPES: readonly EntityTypeDef[] = [
  entity('m2_reference_date', (id) => `/m2/reference/${id}`, false),
  entity('m2_reporting_schedule', (id) => `/m2/reference/schedules/${id}`, false),
  entity('m2_exposure_dataset', (id) => `/m2/reference/exposure/${id}`, false),
  entity('m2_periodic_report', (id) => `/m2/reports/${id}`),
  entity('m2_compilation_snapshot', (id) => `/m2/reports/snapshots/${id}`, false),
  entity('m2_hc_request', (id) => `/m2/requests/${id}`),
  entity('m2_signal', (id) => `/m2/signals/${id}`),
  entity('m2_detection_rule', (id) => `/m2/detection/rules/${id}`, false),
  entity('m2_detection_run', (id) => `/m2/detection/runs/${id}`, false),
  entity('m2_safety_meeting', (id) => `/m2/meetings/${id}`, false),
  entity('m2_foreign_authority', (id) => `/m2/foreign-watch/authorities/${id}`, false),
  entity('m2_foreign_watch_run', (id) => `/m2/foreign-watch/runs/${id}`, false),
  entity('m2_foreign_action', (id) => `/m2/foreign-actions/${id}`),
  entity('m2_significant_change_notice', (id) => `/m2/significant-changes/${id}`),
  entity('m2_risk_management_plan', (id) => `/m2/rmps/${id}`),
  entity('m2_rmp_commitment', (id) => `/m2/rmps/commitments/${id}`, false),
  entity('m2_risk_communication', (id) => `/m2/risk-communications/${id}`),
  entity('m2_inspection_package', (id) => `/m2/inspection/${id}`, false),
  entity('m2_foreign_watch_item', (id) => `/m2/foreign-watch/inbox/${id}`, false),
];

/**
 * Abonnements de M2. Les 13 premiers figurent au §8 de la spec (colonne 3) ; les 15 suivants sont
 * annoncés par l'émetteur (colonne 4) et ajoutés ici (M2-02).
 */
export const M2_SUBSCRIPTIONS: readonly EventSubscriptionDef[] = [
  // §8 de la spec M2 (colonne 3)
  { consumer: 'm2.detection_case_created', event: 'icsr.case.created' },
  { consumer: 'm2.detection_case_locked', event: 'icsr.case.version_locked' },
  { consumer: 'm2.compilation_case_nullified', event: 'icsr.case.nullified' },
  { consumer: 'm2.literature_signal_candidate', event: 'literature.signal_candidate.raised' },
  { consumer: 'm2.literature_asr_finding', event: 'literature.asr_finding.recorded' },
  { consumer: 'm2.submission_sent', event: 'submission.transmission.sent' },
  { consumer: 'm2.submission_receipt_met', event: 'submission.receipt.confirmed' },
  { consumer: 'm2.submission_rejected', event: 'submission.hc.validation_rejected' },
  { consumer: 'm2.deadline_missed_justification', event: 'core.deadline.missed' },
  { consumer: 'm2.signature_applied', event: 'core.signature.applied' },
  { consumer: 'm2.din_status_schedule', event: 'core.presentation.din_status_changed' },
  { consumer: 'm2.quality_complaint_signal', event: 'supply.complaint.adverse_event_detected' },
  { consumer: 'm2.cv_extract_disproportionality', event: 'regwatch.cv_extract.loaded' },
  // Annoncés par l'émetteur (colonne 4), ajoutés par M2-02
  { consumer: 'm2.document_status', event: 'core.document_version.status_changed' },
  { consumer: 'm2.labelling_updated', event: 'homologation.labelling.updated' },
  { consumer: 'm2.case_duplicate_confirmed', event: 'icsr.case.duplicate_confirmed' },
  { consumer: 'm2.case_nullification_requested', event: 'icsr.case.nullification_requested' },
  { consumer: 'm2.case_special_situation', event: 'icsr.case.special_situation_flagged' },
  { consumer: 'm2.case_submitted', event: 'icsr.case.submitted' },
  { consumer: 'm2.case_triaged', event: 'icsr.case.triaged' },
  { consumer: 'm2.meddra_version_activated', event: 'icsr.meddra_version.activated' },
  { consumer: 'm2.case_message_acknowledged', event: 'icsr.message.acknowledged' },
  { consumer: 'm2.rsi_activated', event: 'icsr.rsi.activated' },
  { consumer: 'm2.literature_period_summary', event: 'literature.period_summary.ready' },
  { consumer: 'm2.literature_run_completed', event: 'literature.run.completed' },
  { consumer: 'm2.external_product_changed', event: 'regwatch.external_product.changed' },
  { consumer: 'm2.hha_decided', event: 'supply.hha.decided' },
  { consumer: 'm2.recall_decided', event: 'supply.recall.decided' },
];

function task(code: string, defaultRole: string, requiresOutcome = true): TaskTypeDef {
  return {
    code: `m2.${code}`,
    module: 'm2',
    titleKey: `m2.tasks.${code}`,
    defaultRole,
    requiresOutcome,
  };
}

/** Types de tâches créés par M2 (§3 et §6). */
export const M2_TASK_TYPES: readonly TaskTypeDef[] = [
  /** Demande sans date : obtenir l'échéance auprès de Santé Canada (§3.2 étape 2). */
  task('hc_request.obtain_due_date', 'regulatory_affairs'),
  /** RSSP à moins de 30 j sans risque grave et imminent : répondre à la lettre (C.01.019(3)). */
  task('hc_request.respond_hearing', 'pv_head'),
  /** Demande à moins de 10 j : escalade immédiate. */
  task('hc_request.escalation', 'pv_head'),
  /** Échéance manquée : justification de retard (`core.deadline.missed`). */
  task('deadline.late_justification', 'pv_head'),
  /** Revue manuelle d'une autorité étrangère (connecteur en échec). */
  task('foreign_watch.manual_review', 'pv_specialist'),
  /** Suivi d'une mesure étrangère « décision à venir ». */
  task('foreign_action.follow_up', 'pv_head'),
  /** Mesure étrangère BPF ou qualité : aviser M4. */
  task('foreign_action.notify_m4', 'qa'),
];

/** Manifeste de M2. */
export const M2_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm2',
  contractsVersion: M2_CONTRACTS_VERSION,
  // Le manifeste porte la forme stricte `PermissionDef` ; les rôles conditionnels (ABAC) restent
  // décrits par `M2_PERMISSIONS` et appliqués par les politiques de M2.
  // Rédaction assistée par IA du RSA (IA-01, lot L1) : permissions `m2.ai_draft.*`.
  permissions: [...M2_PERMISSIONS, ...AI_DRAFT_PERMISSIONS].map((p) => ({
    code: p.code,
    labelKey: p.labelKey,
    defaultRoles: [...p.defaultRoles],
  })),
  entityTypes: [
    ...M2_ENTITY_TYPES,
    ...AI_SOURCE_ENTITY_TYPES,
    ...AI_DRAFT_ENTITY_TYPES,
    ...AI_REVIEW_ENTITY_TYPES,
  ],
  deadlineRules: [...M2_DEADLINE_RULES],
  events: [...M2_EVENTS],
  subscriptions: [...M2_SUBSCRIPTIONS],
  retentionClasses: [...M2_RETENTION_CLASSES],
  // Rédaction assistée par IA (IA-01) : indicateur et paramètres `m2.ai.*` (approbateur `qa`).
  featureFlags: [...M2_FEATURE_FLAGS, ...AI_FEATURE_FLAGS, ...AI_SETTINGS],
  taskTypes: [...M2_TASK_TYPES, ...AI_DRAFT_TASK_TYPES],
  navigation: [
    {
      key: 'm2.reports',
      labelKey: 'm2.nav.reports',
      href: '/m2/reports',
      requiredPermission: 'm2.report.read',
      order: 10,
    },
    {
      key: 'm2.signals',
      labelKey: 'm2.nav.signals',
      href: '/m2/signals',
      requiredPermission: 'm2.signal.read',
      order: 20,
    },
    {
      key: 'm2.foreign_actions',
      labelKey: 'm2.nav.foreign_actions',
      href: '/m2/foreign-actions',
      requiredPermission: 'm2.foreign_action.read',
      order: 30,
    },
    {
      key: 'm2.dashboard',
      labelKey: 'm2.nav.dashboard',
      href: '/m2',
      requiredPermission: 'm2.dashboard.read',
      order: 40,
    },
  ],
});
