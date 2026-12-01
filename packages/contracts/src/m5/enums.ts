/**
 * Énumérations de M5 (homologations, veille concurrentielle et réglementaire), transcrites du
 * modèle de données `M5_veille_homologations.md` §5.1 (valeurs des `enum` Prisma et chaînes
 * documentées en commentaire). Partagées par l'API, le travailleur et les événements
 * `homologation.*` et `regwatch.*`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** `M5AuthSubtype` : sous-type d'autorisation (détail de `RegulatoryAuthorization`, CR-M5-01). */
export const M5_AUTH_SUBTYPES = [
  'admin_submission_loa',
  'din_application_div1',
  'ands',
  'rsd_dealer_licence',
  'rsd_licence_amendment',
  'rsd_licence_renewal',
  'rsd_personnel_change',
  'del_amendment',
  'del_foreign_building',
  'del_annual_review',
  'import_permit',
  'export_permit',
  'market_notification',
  'right_to_sell',
  'annual_drug_notification',
  'sterile_activity_notice',
  'ramq_manufacturer_recognition',
  'pcpa_tpf',
  'inesss_evaluation',
  'ramq_listing',
  'small_business_status',
] as const;
/** Valeur de `M5AuthSubtype`. */
export type M5AuthSubtype = (typeof M5_AUTH_SUBTYPES)[number];
/** Schéma de `M5AuthSubtype`. */
export const m5AuthSubtypeSchema = z.enum(M5_AUTH_SUBTYPES);

/** Événement de la machine à états d'une autorisation (§3.2). */
export const M5_AUTH_EVENTS = [
  'start',
  'submit',
  'acknowledge',
  'accept',
  'request_info',
  'respond',
  'issue',
  'refuse',
  'withdraw',
  'activate',
  'renewal_due',
  'renew',
  'suspend',
  'reinstate',
  'expire',
  'cancel',
  'waive_requirement',
] as const;
/** Événement d'autorisation. */
export type M5AuthEvent = (typeof M5_AUTH_EVENTS)[number];
/** Schéma d'un {@link M5AuthEvent}. */
export const m5AuthEventSchema = z.enum(M5_AUTH_EVENTS);

/** Nature d'un événement d'horloge (`M5ClockEvent.kind`). */
export const M5_CLOCK_EVENT_KINDS = [
  'stop',
  'resume',
  'info_request',
  'response',
  'anc',
  'intent_to_refuse',
] as const;
/** Nature d'un événement d'horloge. */
export type M5ClockEventKind = (typeof M5_CLOCK_EVENT_KINDS)[number];
/** Schéma d'un {@link M5ClockEventKind}. */
export const m5ClockEventKindSchema = z.enum(M5_CLOCK_EVENT_KINDS);

/** Statut d'un élément de diligence (`M5DiligenceItem.status`). */
export const M5_DILIGENCE_STATUSES = ['todo', 'in_progress', 'ok', 'issue', 'n_a'] as const;
/** Statut d'un élément de diligence. */
export type M5DiligenceStatus = (typeof M5_DILIGENCE_STATUSES)[number];
/** Schéma d'un {@link M5DiligenceStatus}. */
export const m5DiligenceStatusSchema = z.enum(M5_DILIGENCE_STATUSES);

/** Nature d'une entrée de la liste de veille (`M5WatchlistEntry.kind`). */
export const M5_WATCH_KINDS = ['ingredient', 'company', 'din', 'atc', 'keyword'] as const;
/** Nature d'une entrée de veille. */
export type M5WatchKind = (typeof M5_WATCH_KINDS)[number];
/** Schéma d'un {@link M5WatchKind}. */
export const m5WatchKindSchema = z.enum(M5_WATCH_KINDS);

/** Rôle d'une entrée de veille pour Biomed (`M5WatchlistEntry.role`, `matchedRole`). */
export const M5_WATCH_ROLES = ['our_molecule', 'licensor', 'competitor', 'biomed_din'] as const;
/** Rôle d'une entrée de veille. */
export type M5WatchRole = (typeof M5_WATCH_ROLES)[number];
/** Schéma d'un {@link M5WatchRole}. */
export const m5WatchRoleSchema = z.enum(M5_WATCH_ROLES);

/** Déclencheur d'une ingestion (`M5IngestionRun.trigger`). */
export const M5_RUN_TRIGGERS = ['schedule', 'manual', 'upload', 'backfill'] as const;
/** Déclencheur d'une ingestion. */
export type M5RunTrigger = (typeof M5_RUN_TRIGGERS)[number];
/** Schéma d'un {@link M5RunTrigger}. */
export const m5RunTriggerSchema = z.enum(M5_RUN_TRIGGERS);

/** Nature d'une version de référence (frais ou norme de service). */
export const M5_REFERENCE_KINDS = ['fee', 'standard'] as const;
/** Nature d'une version de référence. */
export type M5ReferenceKind = (typeof M5_REFERENCE_KINDS)[number];
/** Schéma d'un {@link M5ReferenceKind}. */
export const m5ReferenceKindSchema = z.enum(M5_REFERENCE_KINDS);

/** Décision de tri d'une alerte (§3.3). */
export const M5_ALERT_DECISIONS = ['actionable', 'watch', 'dismissed'] as const;
/** Décision de tri d'une alerte. */
export type M5AlertDecision = (typeof M5_ALERT_DECISIONS)[number];
/** Schéma d'un {@link M5AlertDecision}. */
export const m5AlertDecisionSchema = z.enum(M5_ALERT_DECISIONS);

/** Origine d'une mise à jour d'étiquetage (`homologation.labelling.updated.trigger`). */
export const M5_LABELLING_TRIGGERS = ['licensor_update', 'safety_action'] as const;
/** Origine d'une mise à jour d'étiquetage. */
export type M5LabellingTrigger = (typeof M5_LABELLING_TRIGGERS)[number];
/** Schéma d'un {@link M5LabellingTrigger}. */
export const m5LabellingTriggerSchema = z.enum(M5_LABELLING_TRIGGERS);

/** `M5AuthStatus`. */
export const M5_AUTH_STATUSES = [
  'planned',
  'in_preparation',
  'submitted',
  'screening',
  'in_review',
  'clock_stopped',
  'issued',
  'refused',
  'withdrawn',
  'active',
  'renewal_due',
  'suspended',
  'expired',
  'cancelled',
  'not_required',
] as const;
/** Valeur de `M5AuthStatus`. */
export type M5AuthStatus = (typeof M5_AUTH_STATUSES)[number];
/** Schéma de `M5AuthStatus`. */
export const m5AuthStatusSchema = z.enum(M5_AUTH_STATUSES);

/** `M5Scenario`. */
export const M5_SCENARIOS = ['A', 'B', 'C', 'D'] as const;
/** Valeur de `M5Scenario`. */
export type M5Scenario = (typeof M5_SCENARIOS)[number];
/** Schéma de `M5Scenario`. */
export const m5ScenarioSchema = z.enum(M5_SCENARIOS);

/** `M5MilestoneKind`. */
export const M5_MILESTONE_KINDS = ['task', 'milestone', 'gate'] as const;
/** Valeur de `M5MilestoneKind`. */
export type M5MilestoneKind = (typeof M5_MILESTONE_KINDS)[number];
/** Schéma de `M5MilestoneKind`. */
export const m5MilestoneKindSchema = z.enum(M5_MILESTONE_KINDS);

/** `M5MilestoneStatus`. */
export const M5_MILESTONE_STATUSES = [
  'not_started',
  'in_progress',
  'at_risk',
  'late',
  'done',
  'cancelled',
  'not_applicable',
] as const;
/** Valeur de `M5MilestoneStatus`. */
export type M5MilestoneStatus = (typeof M5_MILESTONE_STATUSES)[number];
/** Schéma de `M5MilestoneStatus`. */
export const m5MilestoneStatusSchema = z.enum(M5_MILESTONE_STATUSES);

/** `M5BaselineStatus`. */
export const M5_BASELINE_STATUSES = ['draft', 'frozen', 'superseded'] as const;
/** Valeur de `M5BaselineStatus`. */
export type M5BaselineStatus = (typeof M5_BASELINE_STATUSES)[number];
/** Schéma de `M5BaselineStatus`. */
export const m5BaselineStatusSchema = z.enum(M5_BASELINE_STATUSES);

/** `M5DealStage`. */
export const M5_DEAL_STAGES = [
  'identified',
  'screening',
  'contacted',
  'nda_signed',
  'loi_signed',
  'due_diligence',
  'offer_received',
  'negotiation',
  'agreement_signed',
  'loa_received',
  'abandoned',
] as const;
/** Valeur de `M5DealStage`. */
export type M5DealStage = (typeof M5_DEAL_STAGES)[number];
/** Schéma de `M5DealStage`. */
export const m5DealStageSchema = z.enum(M5_DEAL_STAGES);

/** `M5DealProfile`. */
export const M5_DEAL_PROFILES = [
  'approved_never_marketed',
  'mid_size',
  'competitor_unlikely',
  'existing_partner_ands',
  'brand_holder',
  'unknown',
] as const;
/** Valeur de `M5DealProfile`. */
export type M5DealProfile = (typeof M5_DEAL_PROFILES)[number];
/** Schéma de `M5DealProfile`. */
export const m5DealProfileSchema = z.enum(M5_DEAL_PROFILES);

/** `M5Verification`. */
export const M5_VERIFICATIONS = ['confirmed', 'to_confirm', 'unverifiable', 'superseded'] as const;
/** Valeur de `M5Verification`. */
export type M5Verification = (typeof M5_VERIFICATIONS)[number];
/** Schéma de `M5Verification`. */
export const m5VerificationSchema = z.enum(M5_VERIFICATIONS);

/** `M5Severity`. */
export const M5_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
/** Valeur de `M5Severity`. */
export type M5Severity = (typeof M5_SEVERITIES)[number];
/** Schéma de `M5Severity`. */
export const m5SeveritySchema = z.enum(M5_SEVERITIES);

/** `M5AlertStatus`. */
export const M5_ALERT_STATUSES = [
  'new',
  'actionable',
  'watch',
  'dismissed',
  'task_created',
  'closed',
] as const;
/** Valeur de `M5AlertStatus`. */
export type M5AlertStatus = (typeof M5_ALERT_STATUSES)[number];
/** Schéma de `M5AlertStatus`. */
export const m5AlertStatusSchema = z.enum(M5_ALERT_STATUSES);

/** `M5AlertType`. */
export const M5_ALERT_TYPES = [
  'new_din',
  'din_status_change',
  'new_noc',
  'gsur_added',
  'gsur_removed',
  'shortage',
  'discontinuance',
  'recall',
  'patent_change',
  'data_protection_change',
  'label_update',
  'regulatory_change',
  'connector_failure',
  'standard_exceeded',
  'milestone_slip',
  'npv_delta',
] as const;
/** Valeur de `M5AlertType`. */
export type M5AlertType = (typeof M5_ALERT_TYPES)[number];
/** Schéma de `M5AlertType`. */
export const m5AlertTypeSchema = z.enum(M5_ALERT_TYPES);

/** `M5ImpactLevel`. */
export const M5_IMPACT_LEVELS = [
  'critical',
  'high',
  'medium',
  'low',
  'none',
  'unassessed',
] as const;
/** Valeur de `M5ImpactLevel`. */
export type M5ImpactLevel = (typeof M5_IMPACT_LEVELS)[number];
/** Schéma de `M5ImpactLevel`. */
export const m5ImpactLevelSchema = z.enum(M5_IMPACT_LEVELS);

/** `M5RegItemStatus`. */
export const M5_REG_ITEM_STATUSES = [
  'detected',
  'screened',
  'assessing',
  'assessed',
  'action_plan',
  'implemented',
  'closed',
  'not_applicable',
] as const;
/** Valeur de `M5RegItemStatus`. */
export type M5RegItemStatus = (typeof M5_REG_ITEM_STATUSES)[number];
/** Schéma de `M5RegItemStatus`. */
export const m5RegItemStatusSchema = z.enum(M5_REG_ITEM_STATUSES);

/** `M5DocKind`. */
export const M5_DOC_KINDS = [
  'act',
  'regulation_proposed',
  'regulation_final',
  'order',
  'guidance',
  'policy',
  'notice',
  'form',
  'fee',
  'service_standard',
  'list_update',
  'price_framework',
  'consultation',
  'other',
] as const;
/** Valeur de `M5DocKind`. */
export type M5DocKind = (typeof M5_DOC_KINDS)[number];
/** Schéma de `M5DocKind`. */
export const m5DocKindSchema = z.enum(M5_DOC_KINDS);

/** `M5Jurisdiction`. */
export const M5_JURISDICTIONS = ['federal', 'quebec', 'pan_canadian'] as const;
/** Valeur de `M5Jurisdiction`. */
export type M5Jurisdiction = (typeof M5_JURISDICTIONS)[number];
/** Schéma de `M5Jurisdiction`. */
export const m5JurisdictionSchema = z.enum(M5_JURISDICTIONS);

/** `M5RunStatus`. */
export const M5_RUN_STATUSES = [
  'running',
  'success',
  'partial',
  'failed',
  'skipped_unchanged',
  'manual',
] as const;
/** Valeur de `M5RunStatus`. */
export type M5RunStatus = (typeof M5_RUN_STATUSES)[number];
/** Schéma de `M5RunStatus`. */
export const m5RunStatusSchema = z.enum(M5_RUN_STATUSES);

/** `M5ReportStatus`. */
export const M5_REPORT_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'distributed',
  'superseded',
] as const;
/** Valeur de `M5ReportStatus`. */
export type M5ReportStatus = (typeof M5_REPORT_STATUSES)[number];
/** Schéma de `M5ReportStatus`. */
export const m5ReportStatusSchema = z.enum(M5_REPORT_STATUSES);

/** `M5QuestionStatus`. */
export const M5_QUESTION_STATUSES = ['draft', 'sent', 'answered', 'closed'] as const;
/** Valeur de `M5QuestionStatus`. */
export type M5QuestionStatus = (typeof M5_QUESTION_STATUSES)[number];
/** Schéma de `M5QuestionStatus`. */
export const m5QuestionStatusSchema = z.enum(M5_QUESTION_STATUSES);
