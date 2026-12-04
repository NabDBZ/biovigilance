/**
 * Énumérations de M2 (rapports périodiques, signaux, mesures étrangères, PGR, CRPS), transcrites
 * du modèle de données `M2_rapports_signaux.md` §5 (valeurs des `enum` Prisma). Partagées par
 * l'API, le travailleur et les événements `safety.*`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Statut d'une exécution de veille étrangère (`M2ForeignWatchRun.status`, chaîne documentée). */
export const M2_WATCH_RUN_STATUSES = ['ok', 'failed', 'manual_done'] as const;
/** Statut d'une exécution de veille étrangère. */
export type M2WatchRunStatus = (typeof M2_WATCH_RUN_STATUSES)[number];
/** Schéma d'un {@link M2WatchRunStatus}. */
export const m2WatchRunStatusSchema = z.enum(M2_WATCH_RUN_STATUSES);

/** `M2IbdSource`. */
export const M2_IBD_SOURCES = ['licensor', 'eurd', 'manual'] as const;
/** Valeur de `M2IbdSource`. */
export type M2IbdSource = (typeof M2_IBD_SOURCES)[number];
/** Schéma de `M2IbdSource`. */
export const m2IbdSourceSchema = z.enum(M2_IBD_SOURCES);

/** `M2ScheduleAnchor`. */
export const M2_SCHEDULE_ANCHORS = [
  'ibd',
  'eurd',
  'canadian_authorization',
  'first_sale',
  'custom',
] as const;
/** Valeur de `M2ScheduleAnchor`. */
export type M2ScheduleAnchor = (typeof M2_SCHEDULE_ANCHORS)[number];
/** Schéma de `M2ScheduleAnchor`. */
export const m2ScheduleAnchorSchema = z.enum(M2_SCHEDULE_ANCHORS);

/** `M2ReportType`. */
export const M2_REPORT_TYPES = ['asr', 'irsr'] as const;
/** Valeur de `M2ReportType`. */
export type M2ReportType = (typeof M2_REPORT_TYPES)[number];
/** Schéma de `M2ReportType`. */
export const m2ReportTypeSchema = z.enum(M2_REPORT_TYPES);

/** `M2ReportFormat`. */
export const M2_REPORT_FORMATS = [
  'pbrer',
  'psur',
  'non_standard',
  'semiannual_pair',
  'licensor_pbrer_with_ca_addendum',
  /** RSA au format Santé Canada de Biomed (`TPL-M2-ASR-HC`, IA-01 §2 ; demande 2026-12-04-ia-l1). */
  'hc_asr',
] as const;
/** Valeur de `M2ReportFormat`. */
export type M2ReportFormat = (typeof M2_REPORT_FORMATS)[number];
/** Schéma de `M2ReportFormat`. */
export const m2ReportFormatSchema = z.enum(M2_REPORT_FORMATS);

/** `M2ReportStatus`. */
export const M2_REPORT_STATUSES = [
  'scheduled',
  'data_locked',
  'compiled',
  'drafting',
  'in_review',
  'final',
  'submission_pending',
  'submitted',
  'acknowledged',
  'cancelled',
] as const;
/** Valeur de `M2ReportStatus`. */
export type M2ReportStatus = (typeof M2_REPORT_STATUSES)[number];
/** Schéma de `M2ReportStatus`. */
export const m2ReportStatusSchema = z.enum(M2_REPORT_STATUSES);

/** `M2SigChangeConclusion`. */
export const M2_SIG_CHANGE_CONCLUSIONS = ['pending', 'none', 'significant_change'] as const;
/** Valeur de `M2SigChangeConclusion`. */
export type M2SigChangeConclusion = (typeof M2_SIG_CHANGE_CONCLUSIONS)[number];
/** Schéma de `M2SigChangeConclusion`. */
export const m2SigChangeConclusionSchema = z.enum(M2_SIG_CHANGE_CONCLUSIONS);

/** `M2HcRequestType`. */
export const M2_HC_REQUEST_TYPES = [
  'asr_request',
  'case_report_forms_request',
  'irsr_request',
  'vanessa_21_1_information',
  'vanessa_21_2_label',
  'vanessa_21_31_assessment',
  'vanessa_21_32_study',
  'rmp_request',
  'rmp_clarification',
  'hprc_request',
  'other',
] as const;
/** Valeur de `M2HcRequestType`. */
export type M2HcRequestType = (typeof M2_HC_REQUEST_TYPES)[number];
/** Schéma de `M2HcRequestType`. */
export const m2HcRequestTypeSchema = z.enum(M2_HC_REQUEST_TYPES);

/** `M2HcRequestStatus`. */
export const M2_HC_REQUEST_STATUSES = [
  'received',
  'scoping',
  'due_date_set',
  'in_progress',
  'ready_to_submit',
  'submitted',
  'closed',
] as const;
/** Valeur de `M2HcRequestStatus`. */
export type M2HcRequestStatus = (typeof M2_HC_REQUEST_STATUSES)[number];
/** Schéma de `M2HcRequestStatus`. */
export const m2HcRequestStatusSchema = z.enum(M2_HC_REQUEST_STATUSES);

/** `M2ExposureSource`. */
export const M2_EXPOSURE_SOURCES = [
  'erp_sales',
  'third_party_logistics',
  'licensor',
  'market_data',
  'manual',
] as const;
/** Valeur de `M2ExposureSource`. */
export type M2ExposureSource = (typeof M2_EXPOSURE_SOURCES)[number];
/** Schéma de `M2ExposureSource`. */
export const m2ExposureSourceSchema = z.enum(M2_EXPOSURE_SOURCES);

/** `M2ExposureMethod`. */
export const M2_EXPOSURE_METHODS = [
  'patients',
  'patient_years_from_ddd',
  'prescriptions',
  'units_only',
] as const;
/** Valeur de `M2ExposureMethod`. */
export type M2ExposureMethod = (typeof M2_EXPOSURE_METHODS)[number];
/** Schéma de `M2ExposureMethod`. */
export const m2ExposureMethodSchema = z.enum(M2_EXPOSURE_METHODS);

/** `M2SignalSource`. */
export const M2_SIGNAL_SOURCES = [
  'aggregate_detection',
  'icsr_case_series',
  'literature',
  'foreign_action',
  'licensor_partner',
  'hc_communication',
  'canada_vigilance',
  'quality_complaint',
  'clinical_study',
  'other',
] as const;
/** Valeur de `M2SignalSource`. */
export type M2SignalSource = (typeof M2_SIGNAL_SOURCES)[number];
/** Schéma de `M2SignalSource`. */
export const m2SignalSourceSchema = z.enum(M2_SIGNAL_SOURCES);

/** `M2SignalStatus`. */
export const M2_SIGNAL_STATUSES = [
  'detected',
  'in_validation',
  'not_validated',
  'validated',
  'in_assessment',
  'assessed',
  'action_in_progress',
  'closed',
] as const;
/** Valeur de `M2SignalStatus`. */
export type M2SignalStatus = (typeof M2_SIGNAL_STATUSES)[number];
/** Schéma de `M2SignalStatus`. */
export const m2SignalStatusSchema = z.enum(M2_SIGNAL_STATUSES);

/** `M2SignalConclusion`. */
export const M2_SIGNAL_CONCLUSIONS = [
  'refuted',
  'identified_risk',
  'potential_risk',
  'missing_information',
  'lack_of_efficacy',
  'no_new_information',
] as const;
/** Valeur de `M2SignalConclusion`. */
export type M2SignalConclusion = (typeof M2_SIGNAL_CONCLUSIONS)[number];
/** Schéma de `M2SignalConclusion`. */
export const m2SignalConclusionSchema = z.enum(M2_SIGNAL_CONCLUSIONS);

/** `M2Priority`. */
export const M2_PRIORITIES = ['high', 'medium', 'low'] as const;
/** Valeur de `M2Priority`. */
export type M2Priority = (typeof M2_PRIORITIES)[number];
/** Schéma de `M2Priority`. */
export const m2PrioritySchema = z.enum(M2_PRIORITIES);

/** `M2ActionType`. */
export const M2_ACTION_TYPES = [
  'enhanced_monitoring',
  'label_update',
  'rmp_update',
  'hprc',
  'significant_change_notice',
  'study',
  'licensor_communication',
  'foreign_regulator_info',
  'other',
] as const;
/** Valeur de `M2ActionType`. */
export type M2ActionType = (typeof M2_ACTION_TYPES)[number];
/** Schéma de `M2ActionType`. */
export const m2ActionTypeSchema = z.enum(M2_ACTION_TYPES);

/** `M2ActionStatus`. */
export const M2_ACTION_STATUSES = ['planned', 'in_progress', 'completed', 'cancelled'] as const;
/** Valeur de `M2ActionStatus`. */
export type M2ActionStatus = (typeof M2_ACTION_STATUSES)[number];
/** Schéma de `M2ActionStatus`. */
export const m2ActionStatusSchema = z.enum(M2_ACTION_STATUSES);

/** `M2DetectionMethod`. */
export const M2_DETECTION_METHODS = [
  'case_count_threshold',
  'interval_rate_change',
  'designated_medical_event',
  'special_situation_review',
  'disproportionality_prr',
  'disproportionality_ror',
  'manual_case_review',
] as const;
/** Valeur de `M2DetectionMethod`. */
export type M2DetectionMethod = (typeof M2_DETECTION_METHODS)[number];
/** Schéma de `M2DetectionMethod`. */
export const m2DetectionMethodSchema = z.enum(M2_DETECTION_METHODS);

/** `M2ForeignPart`. */
export const M2_FOREIGN_PARTS = ['A', 'B', 'C'] as const;
/** Valeur de `M2ForeignPart`. */
export type M2ForeignPart = (typeof M2_FOREIGN_PARTS)[number];
/** Schéma de `M2ForeignPart`. */
export const m2ForeignPartSchema = z.enum(M2_FOREIGN_PARTS);

/** `M2WatchMethod`. */
export const M2_WATCH_METHODS = ['rss', 'api', 'email_alert', 'manual_web_review'] as const;
/** Valeur de `M2WatchMethod`. */
export type M2WatchMethod = (typeof M2_WATCH_METHODS)[number];
/** Schéma de `M2WatchMethod`. */
export const m2WatchMethodSchema = z.enum(M2_WATCH_METHODS);

/** `M2ForeignActionType`. */
export const M2_FOREIGN_ACTION_TYPES = [
  'risk_communication',
  'label_change',
  'recall',
  'reassessment',
  'suspension',
  'revocation',
] as const;
/** Valeur de `M2ForeignActionType`. */
export type M2ForeignActionType = (typeof M2_FOREIGN_ACTION_TYPES)[number];
/** Schéma de `M2ForeignActionType`. */
export const m2ForeignActionTypeSchema = z.enum(M2_FOREIGN_ACTION_TYPES);

/** `M2AwarenessSource`. */
export const M2_AWARENESS_SOURCES = [
  'watch_run',
  'licensor',
  'partner',
  'email',
  'hc',
  'other',
] as const;
/** Valeur de `M2AwarenessSource`. */
export type M2AwarenessSource = (typeof M2_AWARENESS_SOURCES)[number];
/** Schéma de `M2AwarenessSource`. */
export const m2AwarenessSourceSchema = z.enum(M2_AWARENESS_SOURCES);

/** `M2Applicability`. */
export const M2_APPLICABILITIES = ['pending', 'in_scope', 'out_of_scope'] as const;
/** Valeur de `M2Applicability`. */
export type M2Applicability = (typeof M2_APPLICABILITIES)[number];
/** Schéma de `M2Applicability`. */
export const m2ApplicabilitySchema = z.enum(M2_APPLICABILITIES);

/** `M2OutOfScopeReason`. */
export const M2_OUT_OF_SCOPE_REASONS = [
  'different_active_ingredient',
  'class_effect_different_moa',
  'not_serious_risk',
  'not_safety_related',
  'action_under_consideration',
  'data_request_only',
  'routine_surveillance',
  'risk_removed_from_label',
  'same_issue_already_notified',
  'authority_not_listed',
  'other',
] as const;
/** Valeur de `M2OutOfScopeReason`. */
export type M2OutOfScopeReason = (typeof M2_OUT_OF_SCOPE_REASONS)[number];
/** Schéma de `M2OutOfScopeReason`. */
export const m2OutOfScopeReasonSchema = z.enum(M2_OUT_OF_SCOPE_REASONS);

/** `M2ForeignChannel`. */
export const M2_FOREIGN_CHANNELS = [
  'esg_form',
  'online_form_gmp_quality',
  'email_fallback_then_esg',
] as const;
/** Valeur de `M2ForeignChannel`. */
export type M2ForeignChannel = (typeof M2_FOREIGN_CHANNELS)[number];
/** Schéma de `M2ForeignChannel`. */
export const m2ForeignChannelSchema = z.enum(M2_FOREIGN_CHANNELS);

/** `M2ForeignStatus`. */
export const M2_FOREIGN_STATUSES = [
  'detected',
  'triaged',
  'not_applicable',
  'assessing',
  'notice_drafting',
  'notice_approved',
  'submitted',
  'follow_up_pending',
  'closed',
] as const;
/** Valeur de `M2ForeignStatus`. */
export type M2ForeignStatus = (typeof M2_FOREIGN_STATUSES)[number];
/** Schéma de `M2ForeignStatus`. */
export const m2ForeignStatusSchema = z.enum(M2_FOREIGN_STATUSES);

/** `M2NoticeOrigin`. */
export const M2_NOTICE_ORIGINS = ['asr', 'signal', 'foreign_action', 'other'] as const;
/** Valeur de `M2NoticeOrigin`. */
export type M2NoticeOrigin = (typeof M2_NOTICE_ORIGINS)[number];
/** Schéma de `M2NoticeOrigin`. */
export const m2NoticeOriginSchema = z.enum(M2_NOTICE_ORIGINS);

/** `M2NoticeStatus`. */
export const M2_NOTICE_STATUSES = [
  'draft',
  'in_review',
  'signed',
  'submitted',
  'acknowledged',
] as const;
/** Valeur de `M2NoticeStatus`. */
export type M2NoticeStatus = (typeof M2_NOTICE_STATUSES)[number];
/** Schéma de `M2NoticeStatus`. */
export const m2NoticeStatusSchema = z.enum(M2_NOTICE_STATUSES);

/** `M2RmpType`. */
export const M2_RMP_TYPES = [
  'standard',
  'licensor_reference_with_csa',
  'cso_trmp',
  'joint_cso_trmp',
] as const;
/** Valeur de `M2RmpType`. */
export type M2RmpType = (typeof M2_RMP_TYPES)[number];
/** Schéma de `M2RmpType`. */
export const m2RmpTypeSchema = z.enum(M2_RMP_TYPES);

/** `M2RmpBasis`. */
export const M2_RMP_BASES = [
  'hc_request',
  'generic_reference_additional_measures',
  'administrative_submission_carryover',
  'din_terms_conditions',
  'voluntary',
] as const;
/** Valeur de `M2RmpBasis`. */
export type M2RmpBasis = (typeof M2_RMP_BASES)[number];
/** Schéma de `M2RmpBasis`. */
export const m2RmpBasisSchema = z.enum(M2_RMP_BASES);

/** `M2RmpStatus`. */
export const M2_RMP_STATUSES = [
  'draft',
  'in_review',
  'approved_internal',
  'submitted',
  'under_hc_review',
  'clarification_requested',
  'accepted',
  'update_required',
  'superseded',
  'withdrawn',
] as const;
/** Valeur de `M2RmpStatus`. */
export type M2RmpStatus = (typeof M2_RMP_STATUSES)[number];
/** Schéma de `M2RmpStatus`. */
export const m2RmpStatusSchema = z.enum(M2_RMP_STATUSES);

/** `M2ConcernCategory`. */
export const M2_CONCERN_CATEGORIES = [
  'important_identified_risk',
  'important_potential_risk',
  'missing_information',
] as const;
/** Valeur de `M2ConcernCategory`. */
export type M2ConcernCategory = (typeof M2_CONCERN_CATEGORIES)[number];
/** Schéma de `M2ConcernCategory`. */
export const m2ConcernCategorySchema = z.enum(M2_CONCERN_CATEGORIES);

/** `M2CommitmentKind`. */
export const M2_COMMITMENT_KINDS = [
  'routine_pv',
  'additional_pv',
  'routine_rmm',
  'additional_rmm',
  'retrospective_pass',
  'prospective_pass',
  'multi_surveillance_report',
  'effectiveness_evaluation',
  'annual_update',
  'other',
] as const;
/** Valeur de `M2CommitmentKind`. */
export type M2CommitmentKind = (typeof M2_COMMITMENT_KINDS)[number];
/** Schéma de `M2CommitmentKind`. */
export const m2CommitmentKindSchema = z.enum(M2_COMMITMENT_KINDS);

/** `M2CommitmentStatus`. */
export const M2_COMMITMENT_STATUSES = [
  'planned',
  'in_progress',
  'completed',
  'overdue',
  'waived',
] as const;
/** Valeur de `M2CommitmentStatus`. */
export type M2CommitmentStatus = (typeof M2_COMMITMENT_STATUSES)[number];
/** Schéma de `M2CommitmentStatus`. */
export const m2CommitmentStatusSchema = z.enum(M2_COMMITMENT_STATUSES);

/** `M2RiskCommType`. */
export const M2_RISK_COMM_TYPES = ['hprc_hcp', 'hprc_public', 'company_communication'] as const;
/** Valeur de `M2RiskCommType`. */
export type M2RiskCommType = (typeof M2_RISK_COMM_TYPES)[number];
/** Schéma de `M2RiskCommType`. */
export const m2RiskCommTypeSchema = z.enum(M2_RISK_COMM_TYPES);

/** `M2RiskCommPriority`. */
export const M2_RISK_COMM_PRIORITIES = ['standard', 'expedited', 'urgent'] as const;
/** Valeur de `M2RiskCommPriority`. */
export type M2RiskCommPriority = (typeof M2_RISK_COMM_PRIORITIES)[number];
/** Schéma de `M2RiskCommPriority`. */
export const m2RiskCommPrioritySchema = z.enum(M2_RISK_COMM_PRIORITIES);

/** `M2RiskCommStatus`. */
export const M2_RISK_COMM_STATUSES = [
  'proposed',
  'drafting',
  'submitted_to_hc',
  'hc_revisions',
  'hc_approved',
  'translating',
  'translation_verified',
  'signed',
  'disseminated',
  'distribution_reported',
  'closed',
] as const;
/** Valeur de `M2RiskCommStatus`. */
export type M2RiskCommStatus = (typeof M2_RISK_COMM_STATUSES)[number];
/** Schéma de `M2RiskCommStatus`. */
export const m2RiskCommStatusSchema = z.enum(M2_RISK_COMM_STATUSES);

/** Tâches de fond de M2 déclenchées par le travailleur (`POST /jobs/{job}/run`). */
export const M2_JOBS = [
  /** Planificateur des RSA (création anticipée, gel à la DLP ; M2-04). */
  'asr_tick',
  /** Exécutions de détection dues (cadence des règles ; M2-12). */
  'detection_due',
  /** Cycles de veille étrangère dus et cycles manqués (M2-15). */
  'foreign_watch_due',
  /** Engagements de PGR en retard (M2-19). */
  'commitments_overdue',
] as const;
export type M2Job = (typeof M2_JOBS)[number];
export const m2JobSchema = z.enum(M2_JOBS);
