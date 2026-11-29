-- Migration M2-01 : schéma de M2 (rapports périodiques, signaux, mesures étrangères, PGR, CRPS).
-- Transcription de M2_rapports_signaux.md §5 ; propriété exclusive de M2 (schema/m2.prisma).
-- Partie 1 : DDL généré par `prisma migrate diff` (énumérations, tables, index, relations M2).
-- Partie 2 : clés étrangères vers le socle (suffixe _xfk), contrôles, déclencheurs.
-- Aucune table d'un autre module n'est modifiée. Aucune PII.

CREATE TYPE "M2IbdSource" AS ENUM ('licensor', 'eurd', 'manual');

CREATE TYPE "M2ScheduleAnchor" AS ENUM ('ibd', 'eurd', 'canadian_authorization', 'first_sale', 'custom');

CREATE TYPE "M2ReportType" AS ENUM ('asr', 'irsr');

CREATE TYPE "M2ReportFormat" AS ENUM ('pbrer', 'psur', 'non_standard', 'semiannual_pair', 'licensor_pbrer_with_ca_addendum');

CREATE TYPE "M2ReportStatus" AS ENUM ('scheduled', 'data_locked', 'compiled', 'drafting', 'in_review', 'final', 'submission_pending', 'submitted', 'acknowledged', 'cancelled');

CREATE TYPE "M2SigChangeConclusion" AS ENUM ('pending', 'none', 'significant_change');

CREATE TYPE "M2HcRequestType" AS ENUM ('asr_request', 'case_report_forms_request', 'irsr_request', 'vanessa_21_1_information', 'vanessa_21_2_label', 'vanessa_21_31_assessment', 'vanessa_21_32_study', 'rmp_request', 'rmp_clarification', 'hprc_request', 'other');

CREATE TYPE "M2HcRequestStatus" AS ENUM ('received', 'scoping', 'due_date_set', 'in_progress', 'ready_to_submit', 'submitted', 'closed');

CREATE TYPE "M2ExposureSource" AS ENUM ('erp_sales', 'third_party_logistics', 'licensor', 'market_data', 'manual');

CREATE TYPE "M2ExposureMethod" AS ENUM ('patients', 'patient_years_from_ddd', 'prescriptions', 'units_only');

CREATE TYPE "M2SignalSource" AS ENUM ('aggregate_detection', 'icsr_case_series', 'literature', 'foreign_action', 'licensor_partner', 'hc_communication', 'canada_vigilance', 'quality_complaint', 'clinical_study', 'other');

CREATE TYPE "M2SignalStatus" AS ENUM ('detected', 'in_validation', 'not_validated', 'validated', 'in_assessment', 'assessed', 'action_in_progress', 'closed');

CREATE TYPE "M2SignalConclusion" AS ENUM ('refuted', 'identified_risk', 'potential_risk', 'missing_information', 'lack_of_efficacy', 'no_new_information');

CREATE TYPE "M2Priority" AS ENUM ('high', 'medium', 'low');

CREATE TYPE "M2ActionType" AS ENUM ('enhanced_monitoring', 'label_update', 'rmp_update', 'hprc', 'significant_change_notice', 'study', 'licensor_communication', 'foreign_regulator_info', 'other');

CREATE TYPE "M2ActionStatus" AS ENUM ('planned', 'in_progress', 'completed', 'cancelled');

CREATE TYPE "M2DetectionMethod" AS ENUM ('case_count_threshold', 'interval_rate_change', 'designated_medical_event', 'special_situation_review', 'disproportionality_prr', 'disproportionality_ror', 'manual_case_review');

CREATE TYPE "M2ForeignPart" AS ENUM ('A', 'B', 'C');

CREATE TYPE "M2WatchMethod" AS ENUM ('rss', 'api', 'email_alert', 'manual_web_review');

CREATE TYPE "M2ForeignActionType" AS ENUM ('risk_communication', 'label_change', 'recall', 'reassessment', 'suspension', 'revocation');

CREATE TYPE "M2AwarenessSource" AS ENUM ('watch_run', 'licensor', 'partner', 'email', 'hc', 'other');

CREATE TYPE "M2Applicability" AS ENUM ('pending', 'in_scope', 'out_of_scope');

CREATE TYPE "M2OutOfScopeReason" AS ENUM ('different_active_ingredient', 'class_effect_different_moa', 'not_serious_risk', 'not_safety_related', 'action_under_consideration', 'data_request_only', 'routine_surveillance', 'risk_removed_from_label', 'same_issue_already_notified', 'authority_not_listed', 'other');

CREATE TYPE "M2ForeignChannel" AS ENUM ('esg_form', 'online_form_gmp_quality', 'email_fallback_then_esg');

CREATE TYPE "M2ForeignStatus" AS ENUM ('detected', 'triaged', 'not_applicable', 'assessing', 'notice_drafting', 'notice_approved', 'submitted', 'follow_up_pending', 'closed');

CREATE TYPE "M2NoticeOrigin" AS ENUM ('asr', 'signal', 'foreign_action', 'other');

CREATE TYPE "M2NoticeStatus" AS ENUM ('draft', 'in_review', 'signed', 'submitted', 'acknowledged');

CREATE TYPE "M2RmpType" AS ENUM ('standard', 'licensor_reference_with_csa', 'cso_trmp', 'joint_cso_trmp');

CREATE TYPE "M2RmpBasis" AS ENUM ('hc_request', 'generic_reference_additional_measures', 'administrative_submission_carryover', 'din_terms_conditions', 'voluntary');

CREATE TYPE "M2RmpStatus" AS ENUM ('draft', 'in_review', 'approved_internal', 'submitted', 'under_hc_review', 'clarification_requested', 'accepted', 'update_required', 'superseded', 'withdrawn');

CREATE TYPE "M2ConcernCategory" AS ENUM ('important_identified_risk', 'important_potential_risk', 'missing_information');

CREATE TYPE "M2CommitmentKind" AS ENUM ('routine_pv', 'additional_pv', 'routine_rmm', 'additional_rmm', 'retrospective_pass', 'prospective_pass', 'multi_surveillance_report', 'effectiveness_evaluation', 'annual_update', 'other');

CREATE TYPE "M2CommitmentStatus" AS ENUM ('planned', 'in_progress', 'completed', 'overdue', 'waived');

CREATE TYPE "M2RiskCommType" AS ENUM ('hprc_hcp', 'hprc_public', 'company_communication');

CREATE TYPE "M2RiskCommPriority" AS ENUM ('standard', 'expedited', 'urgent');

CREATE TYPE "M2RiskCommStatus" AS ENUM ('proposed', 'drafting', 'submitted_to_hc', 'hc_revisions', 'hc_approved', 'translating', 'translation_verified', 'signed', 'disseminated', 'distribution_reported', 'closed');

CREATE TABLE "m2_reference_date" (
    "id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "ibd" DATE,
    "ibd_source" "M2IbdSource",
    "eurd_dlp_frequency_months" INTEGER,
    "evidence_attachment_id" UUID,
    "canadian_authorization_date" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_reference_date_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_reporting_schedule" (
    "id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "product_ids" UUID[],
    "presentation_ids" UUID[],
    "anchor" "M2ScheduleAnchor" NOT NULL,
    "anchor_date" DATE NOT NULL,
    "period_months" INTEGER NOT NULL DEFAULT 12,
    "first_period_start" DATE NOT NULL,
    "default_format" "M2ReportFormat" NOT NULL DEFAULT 'pbrer',
    "contracted_partner_id" UUID,
    "justification" TEXT,
    "approved_document_version_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_reporting_schedule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_exposure_dataset" (
    "id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "region" VARCHAR(8) NOT NULL,
    "source" "M2ExposureSource" NOT NULL,
    "method" "M2ExposureMethod" NOT NULL,
    "units_sold" DECIMAL(18,3),
    "ddd_value" DECIMAL(12,4),
    "ddd_unit" VARCHAR(16),
    "strength_per_unit" DECIMAL(12,4),
    "patient_years" DECIMAL(18,3),
    "patients" INTEGER,
    "prescriptions" INTEGER,
    "assumptions" TEXT NOT NULL,
    "source_attachment_id" UUID NOT NULL,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_exposure_dataset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_periodic_report" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" "M2ReportType" NOT NULL,
    "schedule_id" UUID,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "format" "M2ReportFormat" NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "data_locked_at" TIMESTAMPTZ,
    "status" "M2ReportStatus" NOT NULL DEFAULT 'scheduled',
    "document_id" UUID,
    "final_version_id" UUID,
    "note_to_reviewer_version_id" UUID,
    "rsi_document_version_id" UUID,
    "licensor_pbrer_attachment_id" UUID,
    "foreign_review_attachment_ids" UUID[],
    "sig_change_conclusion" "M2SigChangeConclusion" NOT NULL DEFAULT 'pending',
    "sig_change_rationale" TEXT,
    "language" VARCHAR(2) NOT NULL,
    "hc_request_id" UUID,
    "submission_id" UUID,
    "retention_until" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_periodic_report_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_compilation_snapshot" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" UUID NOT NULL,
    "m1_query" JSONB NOT NULL,
    "m1_case_ids" UUID[],
    "interval_case_count" INTEGER NOT NULL,
    "cumulative_case_count" INTEGER NOT NULL,
    "tabulations" JSONB NOT NULL,
    "special_situations" JSONB NOT NULL,
    "exposure_dataset_ids" UUID[],
    "literature_summary" JSONB NOT NULL,
    "signals_summary" JSONB NOT NULL,
    "foreign_actions_summary" JSONB NOT NULL,
    "rmp_summary" JSONB,
    "meddra_version" VARCHAR(8) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_compilation_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_hc_request" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" "M2HcRequestType" NOT NULL,
    "legal_basis" TEXT NOT NULL,
    "letter_attachment_id" UUID NOT NULL,
    "letter_date" DATE NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "substance_id" UUID,
    "presentation_ids" UUID[],
    "scope" TEXT NOT NULL,
    "requested_format" TEXT,
    "period_start" DATE,
    "period_end" DATE,
    "due_at" TIMESTAMPTZ,
    "due_is_provisional" BOOLEAN NOT NULL DEFAULT false,
    "serious_imminent_risk" BOOLEAN NOT NULL DEFAULT false,
    "hearing_comments_sent_at" TIMESTAMPTZ,
    "status" "M2HcRequestStatus" NOT NULL DEFAULT 'received',
    "deadline_id" UUID,
    "submission_id" UUID,
    "closed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_hc_request_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_signal" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "title" TEXT NOT NULL,
    "meddra_pt_code" INTEGER,
    "meddra_pt_name" TEXT,
    "meddra_version" VARCHAR(8),
    "source_type" "M2SignalSource" NOT NULL,
    "source_refs" JSONB NOT NULL,
    "detected_at" TIMESTAMPTZ NOT NULL,
    "detected_by_id" UUID,
    "status" "M2SignalStatus" NOT NULL DEFAULT 'detected',
    "validation_rationale" TEXT,
    "validated_at" TIMESTAMPTZ,
    "validation_signature_id" UUID,
    "priority" "M2Priority",
    "priority_score" INTEGER,
    "priority_criteria" JSONB,
    "emerging_issue" BOOLEAN NOT NULL DEFAULT false,
    "assessment_document_id" UUID,
    "conclusion" "M2SignalConclusion",
    "decision_rationale" TEXT,
    "decided_at" TIMESTAMPTZ,
    "decision_signature_id" UUID,
    "closed_at" TIMESTAMPTZ,
    "reopen_count" INTEGER NOT NULL DEFAULT 0,
    "licensor_informed_at" TIMESTAMPTZ,
    "next_review_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_signal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_signal_action" (
    "id" UUID NOT NULL,
    "signal_id" UUID NOT NULL,
    "type" "M2ActionType" NOT NULL,
    "description" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ,
    "status" "M2ActionStatus" NOT NULL DEFAULT 'planned',
    "completed_at" TIMESTAMPTZ,
    "linked_entity_ref" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_signal_action_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_detection_rule" (
    "id" UUID NOT NULL,
    "substance_id" UUID,
    "method" "M2DetectionMethod" NOT NULL,
    "params" JSONB NOT NULL,
    "cadence_days" INTEGER NOT NULL,
    "justification" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "approved_version_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_detection_rule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_detection_run" (
    "id" UUID NOT NULL,
    "rule_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "run_at" TIMESTAMPTZ NOT NULL,
    "input_hash" CHAR(64) NOT NULL,
    "results" JSONB NOT NULL,
    "candidates_created" INTEGER NOT NULL DEFAULT 0,
    "reviewer_id" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "review_conclusion" TEXT,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_detection_run_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_safety_meeting" (
    "id" UUID NOT NULL,
    "held_at" TIMESTAMPTZ NOT NULL,
    "attendee_ids" UUID[],
    "signal_ids" UUID[],
    "minutes_document_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_safety_meeting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_foreign_authority" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "part_a" BOOLEAN NOT NULL DEFAULT true,
    "part_b" BOOLEAN NOT NULL DEFAULT true,
    "part_c" BOOLEAN NOT NULL DEFAULT true,
    "human_drugs" BOOLEAN NOT NULL DEFAULT true,
    "method" "M2WatchMethod" NOT NULL,
    "source_urls" TEXT[],
    "check_every_hours" INTEGER NOT NULL DEFAULT 24,
    "hc_list_version" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "inactive_justification" TEXT,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_foreign_authority_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_foreign_watch_run" (
    "id" UUID NOT NULL,
    "authority_id" UUID NOT NULL,
    "run_at" TIMESTAMPTZ NOT NULL,
    "window_from" TIMESTAMPTZ NOT NULL,
    "window_to" TIMESTAMPTZ NOT NULL,
    "method" "M2WatchMethod" NOT NULL,
    "items_scanned" INTEGER NOT NULL,
    "items_matched" INTEGER NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "error" TEXT,
    "reviewer_id" UUID,
    "search_record_id" UUID NOT NULL,
    "evidence_attachment_id" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_foreign_watch_run_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_foreign_action" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "authority_id" UUID NOT NULL,
    "part" "M2ForeignPart" NOT NULL,
    "action_type" "M2ForeignActionType" NOT NULL,
    "action_date" DATE,
    "title" TEXT NOT NULL,
    "source_url" TEXT,
    "foreign_product_name" TEXT,
    "foreign_holder" TEXT,
    "country" TEXT NOT NULL,
    "substance_id" UUID NOT NULL,
    "affected_presentation_ids" UUID[],
    "awareness_at" TIMESTAMPTZ NOT NULL,
    "awareness_source" "M2AwarenessSource" NOT NULL,
    "watch_run_id" UUID,
    "applicability" "M2Applicability" NOT NULL DEFAULT 'pending',
    "out_of_scope_reason" "M2OutOfScopeReason",
    "out_of_scope_rationale" TEXT,
    "qhp_user_id" UUID,
    "qhp_assessment" TEXT,
    "serious_risk" BOOLEAN,
    "safety_related" BOOLEAN,
    "gmp_or_quality" BOOLEAN NOT NULL DEFAULT false,
    "canadian_actions" TEXT,
    "follow_up_decision_pending" BOOLEAN NOT NULL DEFAULT false,
    "combined_with_sig_change" BOOLEAN NOT NULL DEFAULT false,
    "combined_with_c01_a013" BOOLEAN NOT NULL DEFAULT false,
    "notice_document_id" UUID,
    "channel" "M2ForeignChannel",
    "submission_id" UUID,
    "submitted_at" TIMESTAMPTZ,
    "late_justification" TEXT,
    "deadline_id" UUID,
    "related_signal_id" UUID,
    "status" "M2ForeignStatus" NOT NULL DEFAULT 'detected',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_foreign_action_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_significant_change_notice" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "origin" "M2NoticeOrigin" NOT NULL,
    "report_id" UUID,
    "signal_id" UUID,
    "foreign_action_id" UUID,
    "conclusion_at" TIMESTAMPTZ NOT NULL,
    "description" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "clinical_impact" TEXT,
    "planned_actions" JSONB,
    "document_id" UUID,
    "submission_id" UUID,
    "status" "M2NoticeStatus" NOT NULL DEFAULT 'draft',
    "deadline_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_significant_change_notice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_risk_management_plan" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "type" "M2RmpType" NOT NULL,
    "basis" "M2RmpBasis" NOT NULL,
    "version_label" TEXT NOT NULL,
    "previous_version_id" UUID,
    "status" "M2RmpStatus" NOT NULL DEFAULT 'draft',
    "reference_rmp_attachment_id" UUID,
    "body_document_id" UUID,
    "csa_document_id" UUID,
    "summary_fr_document_id" UUID,
    "summary_en_document_id" UUID,
    "note_to_reviewer_document_id" UUID,
    "collaborators" JSONB,
    "proposed_tc_notice_at" DATE,
    "tc_letter_date" DATE,
    "submission_id" UUID,
    "accepted_at" DATE,
    "next_annual_update_due" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_risk_management_plan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_safety_concern" (
    "id" UUID NOT NULL,
    "rmp_id" UUID NOT NULL,
    "category" "M2ConcernCategory" NOT NULL,
    "term" TEXT NOT NULL,
    "meddra_pt_code" INTEGER,
    "description" TEXT,
    "signal_id" UUID,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_safety_concern_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_rmp_commitment" (
    "id" UUID NOT NULL,
    "rmp_id" UUID NOT NULL,
    "kind" "M2CommitmentKind" NOT NULL,
    "description" TEXT NOT NULL,
    "rule_code" TEXT,
    "due_at" DATE,
    "status" "M2CommitmentStatus" NOT NULL DEFAULT 'planned',
    "owner_id" UUID NOT NULL,
    "delegated_partner_id" UUID,
    "evidence_document_id" UUID,
    "completed_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_rmp_commitment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "m2_risk_communication" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" "M2RiskCommType" NOT NULL,
    "priority" "M2RiskCommPriority" NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "signal_id" UUID,
    "foreign_action_id" UUID,
    "rmp_id" UUID,
    "agreed_with_hc_at" TIMESTAMPTZ NOT NULL,
    "status" "M2RiskCommStatus" NOT NULL DEFAULT 'proposed',
    "draft_document_id" UUID,
    "final_fr_version_id" UUID,
    "final_en_version_id" UUID,
    "hc_approved_at" TIMESTAMPTZ,
    "translation_verified_at" TIMESTAMPTZ,
    "disseminated_at" TIMESTAMPTZ,
    "distribution_plan" JSONB,
    "recipients_reached" INTEGER,
    "distribution_report_sent_at" TIMESTAMPTZ,
    "effectiveness_plan" TEXT,
    "effectiveness_document_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,

    CONSTRAINT "m2_risk_communication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "m2_reference_date_substance_id_key" ON "m2_reference_date"("substance_id");

CREATE INDEX "m2_reporting_schedule_substance_id_idx" ON "m2_reporting_schedule"("substance_id");

CREATE INDEX "m2_exposure_dataset_substance_id_period_start_period_end_idx" ON "m2_exposure_dataset"("substance_id", "period_start", "period_end");

CREATE UNIQUE INDEX "m2_periodic_report_number_key" ON "m2_periodic_report"("number");

CREATE INDEX "m2_periodic_report_substance_id_period_end_idx" ON "m2_periodic_report"("substance_id", "period_end");

CREATE UNIQUE INDEX "m2_periodic_report_schedule_id_period_start_key" ON "m2_periodic_report"("schedule_id", "period_start");

CREATE UNIQUE INDEX "m2_hc_request_number_key" ON "m2_hc_request"("number");

CREATE UNIQUE INDEX "m2_signal_number_key" ON "m2_signal"("number");

CREATE INDEX "m2_signal_substance_id_status_idx" ON "m2_signal"("substance_id", "status");

CREATE INDEX "m2_detection_run_substance_id_run_at_idx" ON "m2_detection_run"("substance_id", "run_at");

CREATE UNIQUE INDEX "m2_foreign_authority_code_key" ON "m2_foreign_authority"("code");

CREATE INDEX "m2_foreign_watch_run_authority_id_run_at_idx" ON "m2_foreign_watch_run"("authority_id", "run_at");

CREATE UNIQUE INDEX "m2_foreign_action_number_key" ON "m2_foreign_action"("number");

CREATE INDEX "m2_foreign_action_status_awareness_at_idx" ON "m2_foreign_action"("status", "awareness_at");

CREATE UNIQUE INDEX "m2_significant_change_notice_number_key" ON "m2_significant_change_notice"("number");

CREATE UNIQUE INDEX "m2_risk_management_plan_number_key" ON "m2_risk_management_plan"("number");

CREATE UNIQUE INDEX "m2_risk_communication_number_key" ON "m2_risk_communication"("number");

ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "m2_reporting_schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_hc_request_id_fkey" FOREIGN KEY ("hc_request_id") REFERENCES "m2_hc_request"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "m2_compilation_snapshot" ADD CONSTRAINT "m2_compilation_snapshot_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "m2_signal_action" ADD CONSTRAINT "m2_signal_action_signal_id_fkey" FOREIGN KEY ("signal_id") REFERENCES "m2_signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "m2_safety_concern" ADD CONSTRAINT "m2_safety_concern_rmp_id_fkey" FOREIGN KEY ("rmp_id") REFERENCES "m2_risk_management_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "m2_rmp_commitment" ADD CONSTRAINT "m2_rmp_commitment_rmp_id_fkey" FOREIGN KEY ("rmp_id") REFERENCES "m2_risk_management_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Partie 2
-- ---------------------------------------------------------------------------
-- 2.1 Clés étrangères vers core.prisma (absentes du schéma Prisma) et entre tables M2 non
--     reliées dans Prisma. Les « → Attachment » de la spec visent file_objects (fichier WORM).
ALTER TABLE "m2_reference_date" ADD CONSTRAINT "m2_reference_date_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_reference_date" ADD CONSTRAINT "m2_reference_date_evidence_attachment_id_xfk"
    FOREIGN KEY ("evidence_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_contracted_partner_id_xfk"
    FOREIGN KEY ("contracted_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_approved_document_version_id_xfk"
    FOREIGN KEY ("approved_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_source_attachment_id_xfk"
    FOREIGN KEY ("source_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_validated_by_id_xfk"
    FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_final_version_id_xfk"
    FOREIGN KEY ("final_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_note_to_reviewer_version_id_xfk"
    FOREIGN KEY ("note_to_reviewer_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_rsi_document_version_id_xfk"
    FOREIGN KEY ("rsi_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_licensor_pbrer_attachment_id_xfk"
    FOREIGN KEY ("licensor_pbrer_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_compilation_snapshot" ADD CONSTRAINT "m2_compilation_snapshot_created_by_id_xfk"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_hc_request" ADD CONSTRAINT "m2_hc_request_letter_attachment_id_xfk"
    FOREIGN KEY ("letter_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_hc_request" ADD CONSTRAINT "m2_hc_request_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_hc_request" ADD CONSTRAINT "m2_hc_request_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_hc_request" ADD CONSTRAINT "m2_hc_request_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_detected_by_id_xfk"
    FOREIGN KEY ("detected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_validation_signature_id_xfk"
    FOREIGN KEY ("validation_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_assessment_document_id_xfk"
    FOREIGN KEY ("assessment_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_decision_signature_id_xfk"
    FOREIGN KEY ("decision_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_signal_action" ADD CONSTRAINT "m2_signal_action_owner_id_xfk"
    FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_detection_rule" ADD CONSTRAINT "m2_detection_rule_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_detection_rule" ADD CONSTRAINT "m2_detection_rule_approved_version_id_xfk"
    FOREIGN KEY ("approved_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_detection_run" ADD CONSTRAINT "m2_detection_run_rule_id_xfk"
    FOREIGN KEY ("rule_id") REFERENCES "m2_detection_rule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_detection_run" ADD CONSTRAINT "m2_detection_run_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_detection_run" ADD CONSTRAINT "m2_detection_run_reviewer_id_xfk"
    FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_safety_meeting" ADD CONSTRAINT "m2_safety_meeting_minutes_document_id_xfk"
    FOREIGN KEY ("minutes_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_authority_id_xfk"
    FOREIGN KEY ("authority_id") REFERENCES "m2_foreign_authority"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_reviewer_id_xfk"
    FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_evidence_attachment_id_xfk"
    FOREIGN KEY ("evidence_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_authority_id_xfk"
    FOREIGN KEY ("authority_id") REFERENCES "m2_foreign_authority"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_watch_run_id_xfk"
    FOREIGN KEY ("watch_run_id") REFERENCES "m2_foreign_watch_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_qhp_user_id_xfk"
    FOREIGN KEY ("qhp_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_notice_document_id_xfk"
    FOREIGN KEY ("notice_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_related_signal_id_xfk"
    FOREIGN KEY ("related_signal_id") REFERENCES "m2_signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_report_id_xfk"
    FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_signal_id_xfk"
    FOREIGN KEY ("signal_id") REFERENCES "m2_signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_foreign_action_id_xfk"
    FOREIGN KEY ("foreign_action_id") REFERENCES "m2_foreign_action"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_previous_version_id_xfk"
    FOREIGN KEY ("previous_version_id") REFERENCES "m2_risk_management_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_reference_rmp_attachment_id_xfk"
    FOREIGN KEY ("reference_rmp_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_body_document_id_xfk"
    FOREIGN KEY ("body_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_csa_document_id_xfk"
    FOREIGN KEY ("csa_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_summary_fr_document_id_xfk"
    FOREIGN KEY ("summary_fr_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_summary_en_document_id_xfk"
    FOREIGN KEY ("summary_en_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_note_to_reviewer_document_id_xfk"
    FOREIGN KEY ("note_to_reviewer_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_safety_concern" ADD CONSTRAINT "m2_safety_concern_signal_id_xfk"
    FOREIGN KEY ("signal_id") REFERENCES "m2_signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_rmp_commitment" ADD CONSTRAINT "m2_rmp_commitment_owner_id_xfk"
    FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_rmp_commitment" ADD CONSTRAINT "m2_rmp_commitment_delegated_partner_id_xfk"
    FOREIGN KEY ("delegated_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_rmp_commitment" ADD CONSTRAINT "m2_rmp_commitment_evidence_document_id_xfk"
    FOREIGN KEY ("evidence_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_signal_id_xfk"
    FOREIGN KEY ("signal_id") REFERENCES "m2_signal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_foreign_action_id_xfk"
    FOREIGN KEY ("foreign_action_id") REFERENCES "m2_foreign_action"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_rmp_id_xfk"
    FOREIGN KEY ("rmp_id") REFERENCES "m2_risk_management_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_draft_document_id_xfk"
    FOREIGN KEY ("draft_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_final_fr_version_id_xfk"
    FOREIGN KEY ("final_fr_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_final_en_version_id_xfk"
    FOREIGN KEY ("final_en_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_effectiveness_document_id_xfk"
    FOREIGN KEY ("effectiveness_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK ; M2 §5)
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_period_chk"
    CHECK ("period_end" >= "period_start");
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_number_chk"
    CHECK ("number" ~ '^BIO-(ASR|IRSR)-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_language_chk"
    CHECK ("language" IN ('fr', 'en'));
ALTER TABLE "m2_periodic_report" ADD CONSTRAINT "m2_periodic_report_final_chk"
    CHECK ("status" NOT IN ('final', 'submission_pending', 'submitted', 'acknowledged')
        OR ("final_version_id" IS NOT NULL AND "sig_change_conclusion" <> 'pending'));
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_period_chk"
    CHECK ("period_end" >= "period_start");
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_assumptions_chk"
    CHECK (length(btrim("assumptions")) > 0);
ALTER TABLE "m2_exposure_dataset" ADD CONSTRAINT "m2_exposure_dataset_validated_chk"
    CHECK (("validated_by_id" IS NULL) = ("validated_at" IS NULL));
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_months_chk"
    CHECK ("period_months" BETWEEN 1 AND 12);
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_justification_chk"
    CHECK ("anchor" = 'ibd' OR length(btrim(coalesce("justification", ''))) > 0);
ALTER TABLE "m2_compilation_snapshot" ADD CONSTRAINT "m2_compilation_snapshot_sha_chk"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m2_hc_request" ADD CONSTRAINT "m2_hc_request_number_chk"
    CHECK ("number" ~ '^BIO-HCR-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_number_chk"
    CHECK ("number" ~ '^BIO-SIG-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_signal" ADD CONSTRAINT "m2_signal_validation_chk"
    CHECK ("status" NOT IN ('validated', 'not_validated')
        OR ("validated_at" IS NOT NULL AND length(btrim(coalesce("validation_rationale", ''))) > 0
            AND "validation_signature_id" IS NOT NULL));
ALTER TABLE "m2_detection_rule" ADD CONSTRAINT "m2_detection_rule_cadence_chk"
    CHECK ("cadence_days" > 0 AND length(btrim("justification")) > 0);
ALTER TABLE "m2_foreign_authority" ADD CONSTRAINT "m2_foreign_authority_cycle_chk"
    CHECK ("check_every_hours" BETWEEN 1 AND 72);
ALTER TABLE "m2_foreign_authority" ADD CONSTRAINT "m2_foreign_authority_inactive_chk"
    CHECK ("active" OR length(btrim(coalesce("inactive_justification", ''))) > 0);
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_status_chk"
    CHECK ("status" IN ('ok', 'failed', 'manual_done'));
ALTER TABLE "m2_foreign_watch_run" ADD CONSTRAINT "m2_foreign_watch_run_counts_chk"
    CHECK ("items_scanned" >= 0 AND "items_matched" >= 0 AND "items_matched" <= "items_scanned");
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_number_chk"
    CHECK ("number" ~ '^BIO-FA-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_foreign_action" ADD CONSTRAINT "m2_foreign_action_out_of_scope_chk"
    CHECK ("applicability" <> 'out_of_scope'
        OR ("out_of_scope_reason" IS NOT NULL AND "out_of_scope_rationale" IS NOT NULL));
ALTER TABLE "m2_significant_change_notice" ADD CONSTRAINT "m2_significant_change_notice_number_chk"
    CHECK ("number" ~ '^BIO-SCN-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_risk_management_plan" ADD CONSTRAINT "m2_risk_management_plan_number_chk"
    CHECK ("number" ~ '^BIO-RMP-[0-9]{4}-[0-9]{4,6}$');
ALTER TABLE "m2_risk_communication" ADD CONSTRAINT "m2_risk_communication_number_chk"
    CHECK ("number" ~ '^BIO-HPRC-[0-9]{4}-[0-9]{4,6}$');

-- 2.3 Aucun chevauchement de périodes dans un calendrier (M2 §5) : déclencheur au lieu de
--     `EXCLUDE USING gist` (btree_gist non déclarée par core.prisma). Verrou par calendrier pour
--     sérialiser les insertions concurrentes. Les rapports annulés ou supprimés logiquement
--     n'occupent plus leur période.
CREATE FUNCTION "m2_periodic_report_no_overlap"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."schedule_id" IS NULL OR NEW."deleted_at" IS NOT NULL OR NEW."status" = 'cancelled' THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW."schedule_id"::text, 2));
    IF EXISTS (
        SELECT 1 FROM "m2_periodic_report" r
        WHERE r."schedule_id" = NEW."schedule_id" AND r."id" <> NEW."id"
          AND r."deleted_at" IS NULL AND r."status" <> 'cancelled'
          AND daterange(r."period_start", r."period_end", '[]')
              && daterange(NEW."period_start", NEW."period_end", '[]')
    ) THEN
        RAISE EXCEPTION 'M2_PERIOD_OVERLAP: période % → % chevauchante (calendrier %)',
            NEW."period_start", NEW."period_end", NEW."schedule_id" USING ERRCODE = '23P01';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m2_periodic_report_no_overlap" BEFORE INSERT OR UPDATE ON "m2_periodic_report"
    FOR EACH ROW EXECUTE FUNCTION "m2_periodic_report_no_overlap"();

-- 2.4 Instantanés de compilation immuables (reproductibilité, REQ-M2-013) ; heure 0 d'une
--     mesure étrangère protégée par l'audit applicatif (modification motivée) : pas de garde SQL.
CREATE TRIGGER "m2_compilation_snapshot_append_only" BEFORE UPDATE ON "m2_compilation_snapshot"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m2_foreign_watch_run_append_only" BEFORE UPDATE ON "m2_foreign_watch_run"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();

-- 2.5 Aucune suppression physique (CLAUDE.md §2 ; REQ-M2-012, conservation 25 ans).
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m2_reference_date', 'm2_reporting_schedule', 'm2_exposure_dataset',
        'm2_periodic_report', 'm2_compilation_snapshot', 'm2_hc_request', 'm2_signal',
        'm2_signal_action', 'm2_detection_rule', 'm2_detection_run', 'm2_safety_meeting',
        'm2_foreign_authority', 'm2_foreign_watch_run', 'm2_foreign_action',
        'm2_significant_change_notice', 'm2_risk_management_plan', 'm2_safety_concern',
        'm2_rmp_commitment', 'm2_risk_communication'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;
