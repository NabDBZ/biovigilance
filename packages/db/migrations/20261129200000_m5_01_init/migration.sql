-- Migration du lot M5-01 (propriété M5) : homologations, veille, registre des recherches, VAN, rapport.
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M5 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, index partiel, suppression logique.

-- CreateEnum
CREATE TYPE "M5AuthSubtype" AS ENUM ('admin_submission_loa', 'din_application_div1', 'ands', 'rsd_dealer_licence', 'rsd_licence_amendment', 'rsd_licence_renewal', 'rsd_personnel_change', 'del_amendment', 'del_foreign_building', 'del_annual_review', 'import_permit', 'export_permit', 'market_notification', 'right_to_sell', 'annual_drug_notification', 'sterile_activity_notice', 'ramq_manufacturer_recognition', 'pcpa_tpf', 'inesss_evaluation', 'ramq_listing', 'small_business_status');

-- CreateEnum
CREATE TYPE "M5AuthStatus" AS ENUM ('planned', 'in_preparation', 'submitted', 'screening', 'in_review', 'clock_stopped', 'issued', 'refused', 'withdrawn', 'active', 'renewal_due', 'suspended', 'expired', 'cancelled', 'not_required');

-- CreateEnum
CREATE TYPE "M5Scenario" AS ENUM ('A', 'B', 'C', 'D');

-- CreateEnum
CREATE TYPE "M5MilestoneKind" AS ENUM ('task', 'milestone', 'gate');

-- CreateEnum
CREATE TYPE "M5MilestoneStatus" AS ENUM ('not_started', 'in_progress', 'at_risk', 'late', 'done', 'cancelled', 'not_applicable');

-- CreateEnum
CREATE TYPE "M5BaselineStatus" AS ENUM ('draft', 'frozen', 'superseded');

-- CreateEnum
CREATE TYPE "M5DealStage" AS ENUM ('identified', 'screening', 'contacted', 'nda_signed', 'loi_signed', 'due_diligence', 'offer_received', 'negotiation', 'agreement_signed', 'loa_received', 'abandoned');

-- CreateEnum
CREATE TYPE "M5DealProfile" AS ENUM ('approved_never_marketed', 'mid_size', 'competitor_unlikely', 'existing_partner_ands', 'brand_holder', 'unknown');

-- CreateEnum
CREATE TYPE "M5Verification" AS ENUM ('confirmed', 'to_confirm', 'unverifiable', 'superseded');

-- CreateEnum
CREATE TYPE "M5Severity" AS ENUM ('critical', 'high', 'medium', 'low', 'info');

-- CreateEnum
CREATE TYPE "M5AlertStatus" AS ENUM ('new', 'actionable', 'watch', 'dismissed', 'task_created', 'closed');

-- CreateEnum
CREATE TYPE "M5AlertType" AS ENUM ('new_din', 'din_status_change', 'new_noc', 'gsur_added', 'gsur_removed', 'shortage', 'discontinuance', 'recall', 'patent_change', 'data_protection_change', 'label_update', 'regulatory_change', 'connector_failure', 'standard_exceeded', 'milestone_slip', 'npv_delta');

-- CreateEnum
CREATE TYPE "M5ImpactLevel" AS ENUM ('critical', 'high', 'medium', 'low', 'none', 'unassessed');

-- CreateEnum
CREATE TYPE "M5RegItemStatus" AS ENUM ('detected', 'screened', 'assessing', 'assessed', 'action_plan', 'implemented', 'closed', 'not_applicable');

-- CreateEnum
CREATE TYPE "M5DocKind" AS ENUM ('act', 'regulation_proposed', 'regulation_final', 'order', 'guidance', 'policy', 'notice', 'form', 'fee', 'service_standard', 'list_update', 'price_framework', 'consultation', 'other');

-- CreateEnum
CREATE TYPE "M5Jurisdiction" AS ENUM ('federal', 'quebec', 'pan_canadian');

-- CreateEnum
CREATE TYPE "M5RunStatus" AS ENUM ('running', 'success', 'partial', 'failed', 'skipped_unchanged', 'manual');

-- CreateEnum
CREATE TYPE "M5ReportStatus" AS ENUM ('draft', 'in_review', 'approved', 'distributed', 'superseded');

-- CreateEnum
CREATE TYPE "M5QuestionStatus" AS ENUM ('draft', 'sent', 'answered', 'closed');

-- CreateTable
CREATE TABLE "m5_authorization_detail" (
    "id" UUID NOT NULL,
    "authorization_id" UUID NOT NULL,
    "subtype" "M5AuthSubtype" NOT NULL,
    "status" "M5AuthStatus" NOT NULL DEFAULT 'planned',
    "scenario" "M5Scenario" NOT NULL DEFAULT 'D',
    "authority" TEXT NOT NULL,
    "dossier_number" TEXT,
    "installation_label" TEXT,
    "licensor_partner_id" UUID,
    "substance_ids" UUID[],
    "service_standard_code" TEXT,
    "fee_code" TEXT,
    "fee_expected_cad" DECIMAL(12,2),
    "fee_sme_applied" BOOLEAN NOT NULL DEFAULT false,
    "fee_credit_applied" BOOLEAN NOT NULL DEFAULT false,
    "fee_invoiced_cad" DECIMAL(12,2),
    "fee_paid_at" TIMESTAMPTZ(6),
    "planned_submission_at" TIMESTAMPTZ(6),
    "submitted_at" TIMESTAMPTZ(6),
    "acknowledged_at" TIMESTAMPTZ(6),
    "clock_stopped_days" INTEGER NOT NULL DEFAULT 0,
    "decision_at" TIMESTAMPTZ(6),
    "issued_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "submission_id" UUID,
    "conditions" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m5_authorization_detail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_authorization_presentation" (
    "authorization_detail_id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,

    CONSTRAINT "m5_authorization_presentation_pkey" PRIMARY KEY ("authorization_detail_id","product_presentation_id")
);

-- CreateTable
CREATE TABLE "m5_clock_event" (
    "id" UUID NOT NULL,
    "authorization_detail_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "document_id" UUID,
    "note" TEXT,

    CONSTRAINT "m5_clock_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_service_standard" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "authority" TEXT NOT NULL,
    "label_fr" TEXT NOT NULL,
    "label_en" TEXT NOT NULL,
    "segments" JSONB NOT NULL,
    "total_days" INTEGER NOT NULL,
    "start_event" TEXT NOT NULL,
    "clock_stop_allowed" BOOLEAN NOT NULL,
    "performance_target_pct" INTEGER,
    "last_published_perf" TEXT,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),
    "source_url" TEXT NOT NULL,
    "verification" "M5Verification" NOT NULL,
    "search_record_id" UUID,
    "proposed_by_id" UUID NOT NULL,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),

    CONSTRAINT "m5_service_standard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_fee_schedule" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "label_fr" TEXT NOT NULL,
    "label_en" TEXT NOT NULL,
    "amount_cad" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),
    "sme_reduction_pct" INTEGER NOT NULL DEFAULT 0,
    "credit_if_std_missed" INTEGER NOT NULL DEFAULT 0,
    "billing_trigger" TEXT,
    "payable_days" INTEGER,
    "source_url" TEXT NOT NULL,
    "verification" "M5Verification" NOT NULL,
    "search_record_id" UUID,
    "proposed_by_id" UUID NOT NULL,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),

    CONSTRAINT "m5_fee_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_benchmark" (
    "id" UUID NOT NULL,
    "subtype" "M5AuthSubtype" NOT NULL,
    "product_label" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "days_to_first_question" INTEGER,
    "days_to_decision" INTEGER,
    "source_ref" TEXT NOT NULL,
    "confidential" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "m5_benchmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_baseline" (
    "id" UUID NOT NULL,
    "scenario" "M5Scenario" NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "M5BaselineStatus" NOT NULL DEFAULT 'draft',
    "day0" TIMESTAMPTZ(6) NOT NULL,
    "imported_from" TEXT,
    "imported_sha256" TEXT,
    "frozen_at" TIMESTAMPTZ(6),
    "signature_doc_version_id" UUID,
    "superseded_at" TIMESTAMPTZ(6),
    "change_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m5_baseline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_milestone" (
    "id" UUID NOT NULL,
    "baseline_id" UUID NOT NULL,
    "plan_code" TEXT NOT NULL,
    "kind" "M5MilestoneKind" NOT NULL DEFAULT 'milestone',
    "name" TEXT NOT NULL,
    "phase" TEXT,
    "wave" TEXT,
    "product_ids" UUID[],
    "authorization_detail_id" UUID,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "base_start_month" DECIMAL(5,2),
    "base_end_month" DECIMAL(5,2) NOT NULL,
    "base_end_opt_month" DECIMAL(5,2),
    "base_end_pess_month" DECIMAL(5,2),
    "base_start_date" TIMESTAMPTZ(6),
    "base_end_date" TIMESTAMPTZ(6) NOT NULL,
    "forecast_end_date" TIMESTAMPTZ(6),
    "forecast_note" TEXT,
    "actual_start_date" TIMESTAMPTZ(6),
    "actual_end_date" TIMESTAMPTZ(6),
    "status" "M5MilestoneStatus" NOT NULL DEFAULT 'not_started',
    "official_delay_text" TEXT,
    "industry_delay_text" TEXT,
    "owner_person_id" UUID,
    "source_ref" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m5_milestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_milestone_dependency" (
    "milestone_id" UUID NOT NULL,
    "depends_on_id" UUID NOT NULL,
    "lag_days" INTEGER NOT NULL DEFAULT 0,
    "soft" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "m5_milestone_dependency_pkey" PRIMARY KEY ("milestone_id","depends_on_id")
);

-- CreateTable
CREATE TABLE "m5_milestone_snapshot" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(6) NOT NULL,
    "forecast_end_date" TIMESTAMPTZ(6),
    "actual_end_date" TIMESTAMPTZ(6),
    "variance_days" INTEGER NOT NULL,
    "status" "M5MilestoneStatus" NOT NULL,

    CONSTRAINT "m5_milestone_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_recurring_obligation" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "rule_code" TEXT NOT NULL,
    "rrule" TEXT NOT NULL,
    "authorization_detail_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "m5_recurring_obligation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_licensor_deal" (
    "id" UUID NOT NULL,
    "partner_id" UUID,
    "candidate_name" TEXT NOT NULL,
    "product_id" UUID NOT NULL,
    "profile" "M5DealProfile" NOT NULL DEFAULT 'unknown',
    "stage" "M5DealStage" NOT NULL DEFAULT 'identified',
    "priority" INTEGER NOT NULL DEFAULT 3,
    "licensor_drug_codes" INTEGER[],
    "licensor_dins" TEXT[],
    "manufactures_in_canada" BOOLEAN,
    "mra_country" BOOLEAN,
    "nda_signed_at" TIMESTAMPTZ(6),
    "loi_signed_at" TIMESTAMPTZ(6),
    "offer_supply_price_pct" DECIMAL(5,2),
    "offer_royalty_pct" DECIMAL(5,2),
    "offer_upfront_cad" DECIMAL(14,2),
    "offer_milestones_cad" DECIMAL(14,2),
    "offer_term_years" INTEGER,
    "offer_exclusivity_qc" BOOLEAN,
    "offer_min_qty" TEXT,
    "offer_erosion_clause" TEXT,
    "agreement_signed_at" TIMESTAMPTZ(6),
    "agreement_document_id" UUID,
    "loa_received_at" TIMESTAMPTZ(6),
    "loa_document_id" UUID,
    "next_step" TEXT,
    "next_step_due_at" TIMESTAMPTZ(6),
    "owner_user_id" UUID,
    "abandon_reason" TEXT,
    "bdpp_verified_search_id" UUID,
    "correction_note" TEXT,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m5_licensor_deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_deal_contact" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "role_title" TEXT,

    CONSTRAINT "m5_deal_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_diligence_item" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "item_code" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "due_at" TIMESTAMPTZ(6),
    "evidence_document_id" UUID,
    "note" TEXT,

    CONSTRAINT "m5_diligence_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_source" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "connector_key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "publisher_frequency" TEXT NOT NULL,
    "poll_cron" TEXT NOT NULL,
    "licence" TEXT NOT NULL,
    "attribution" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL,
    "last_success_at" TIMESTAMPTZ(6),
    "last_failure_at" TIMESTAMPTZ(6),
    "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
    "verification" "M5Verification" NOT NULL,

    CONSTRAINT "m5_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_ingestion_run" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "finished_at" TIMESTAMPTZ(6),
    "status" "M5RunStatus" NOT NULL,
    "trigger" TEXT NOT NULL,
    "cursor" JSONB,
    "items_fetched" INTEGER NOT NULL DEFAULT 0,
    "items_new" INTEGER NOT NULL DEFAULT 0,
    "items_changed" INTEGER NOT NULL DEFAULT 0,
    "raw_object_keys" TEXT[],
    "raw_sha256" TEXT[],
    "http_etag" TEXT,
    "http_last_modified" TEXT,
    "error" TEXT,
    "search_record_id" UUID NOT NULL,

    CONSTRAINT "m5_ingestion_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_external_drug_product" (
    "drug_code" INTEGER NOT NULL,
    "din" TEXT,
    "brand_name" TEXT NOT NULL,
    "company_code" INTEGER,
    "company_name" TEXT NOT NULL,
    "product_categorization" TEXT,
    "class_name" TEXT,
    "status" TEXT NOT NULL,
    "status_date" TIMESTAMPTZ(6),
    "original_market_date" TIMESTAMPTZ(6),
    "schedules" TEXT[],
    "ingredients" JSONB NOT NULL,
    "forms" TEXT[],
    "routes" TEXT[],
    "atc" TEXT,
    "last_update_date" TIMESTAMPTZ(6),
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "m5_external_drug_product_pkey" PRIMARY KEY ("drug_code")
);

-- CreateTable
CREATE TABLE "m5_external_change" (
    "id" UUID NOT NULL,
    "drug_code" INTEGER NOT NULL,
    "field" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "detected_at" TIMESTAMPTZ(6) NOT NULL,
    "run_id" UUID NOT NULL,

    CONSTRAINT "m5_external_change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_noc_record" (
    "noc_number" INTEGER NOT NULL,
    "noc_date" TIMESTAMPTZ(6) NOT NULL,
    "manufacturer_name" TEXT NOT NULL,
    "submission_type" TEXT,
    "submission_class" TEXT,
    "is_supplement" BOOLEAN,
    "reason_submission" TEXT,
    "product_type" TEXT,
    "crp_product_name" TEXT,
    "crp_company_name" TEXT,
    "dins" TEXT[],
    "ingredients" JSONB NOT NULL,
    "therapeutic_class" TEXT,
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "m5_noc_record_pkey" PRIMARY KEY ("noc_number")
);

-- CreateTable
CREATE TABLE "m5_generic_under_review" (
    "id" UUID NOT NULL,
    "ingredients" TEXT NOT NULL,
    "company_name" TEXT,
    "therapeutic_area" TEXT NOT NULL,
    "accepted_year_month" TEXT NOT NULL,
    "row_hash" TEXT NOT NULL,
    "first_list_as_of" TIMESTAMPTZ(6) NOT NULL,
    "last_list_as_of" TIMESTAMPTZ(6) NOT NULL,
    "removed_from_list_as_of" TIMESTAMPTZ(6),

    CONSTRAINT "m5_generic_under_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_shortage_report" (
    "report_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "din" TEXT,
    "brand_name" TEXT,
    "company_name" TEXT,
    "ingredients" TEXT,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "anticipated_start" TIMESTAMPTZ(6),
    "actual_start" TIMESTAMPTZ(6),
    "estimated_end" TIMESTAMPTZ(6),
    "discontinuation_date" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "m5_shortage_report_pkey" PRIMARY KEY ("report_id")
);

-- CreateTable
CREATE TABLE "m5_recall" (
    "nid" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "product" TEXT,
    "issue" TEXT,
    "category" TEXT,
    "recall_class" TEXT,
    "last_updated" TIMESTAMPTZ(6) NOT NULL,
    "archived" BOOLEAN NOT NULL,
    "lang" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "m5_recall_pkey" PRIMARY KEY ("nid")
);

-- CreateTable
CREATE TABLE "m5_patent_listing" (
    "id" UUID NOT NULL,
    "drug_id" TEXT NOT NULL,
    "form_id" TEXT,
    "patent_number" TEXT,
    "din" TEXT,
    "ingredient" TEXT,
    "brand_name" TEXT,
    "first_person" TEXT,
    "filing_date" TIMESTAMPTZ(6),
    "grant_date" TIMESTAMPTZ(6),
    "expiry_date" TIMESTAMPTZ(6),
    "raw" JSONB NOT NULL,
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "m5_patent_listing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_data_protection_entry" (
    "id" UUID NOT NULL,
    "medicinal_ingredient" TEXT NOT NULL,
    "submission_number" TEXT NOT NULL,
    "innovative_drug" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL,
    "noc_date" TIMESTAMPTZ(6) NOT NULL,
    "no_file_date" TIMESTAMPTZ(6) NOT NULL,
    "pediatric_extension" BOOLEAN NOT NULL,
    "protection_end_date" TIMESTAMPTZ(6) NOT NULL,
    "section" TEXT NOT NULL,
    "register_updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m5_data_protection_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_watchlist_entry" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "product_id" UUID,
    "substance_id" UUID,
    "role" TEXT NOT NULL,
    "source_codes" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "m5_watchlist_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_alert" (
    "id" UUID NOT NULL,
    "type" "M5AlertType" NOT NULL,
    "severity" "M5Severity" NOT NULL,
    "status" "M5AlertStatus" NOT NULL DEFAULT 'new',
    "dedup_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "watchlist_entry_id" UUID,
    "product_id" UUID,
    "deal_id" UUID,
    "run_id" UUID,
    "triaged_by_id" UUID,
    "triaged_at" TIMESTAMPTZ(6),
    "decision_reason" TEXT,
    "task_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m5_alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_regulatory_item" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "jurisdiction" "M5Jurisdiction" NOT NULL,
    "doc_kind" "M5DocKind" NOT NULL,
    "published_at" TIMESTAMPTZ(6),
    "effective_date" TIMESTAMPTZ(6),
    "comment_deadline" TIMESTAMPTZ(6),
    "detected_at" TIMESTAMPTZ(6) NOT NULL,
    "content_hash" TEXT NOT NULL,
    "diff_object_key" TEXT,
    "matched_keywords" TEXT[],
    "scope" INTEGER,
    "nature" INTEGER,
    "urgency" INTEGER,
    "score" INTEGER,
    "impact" "M5ImpactLevel" NOT NULL DEFAULT 'unassessed',
    "impact_rationale" TEXT,
    "affected_areas" TEXT[],
    "affected_modules" TEXT[],
    "affected_authorization_ids" UUID[],
    "status" "M5RegItemStatus" NOT NULL DEFAULT 'detected',
    "assessed_by_id" UUID,
    "assessed_at" TIMESTAMPTZ(6),
    "review_doc_version_id" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m5_regulatory_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_regulatory_item_task" (
    "regulatory_item_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,

    CONSTRAINT "m5_regulatory_item_task_pkey" PRIMARY KEY ("regulatory_item_id","task_id")
);

-- CreateTable
CREATE TABLE "m5_reference_fact" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "domain" TEXT NOT NULL,
    "statement_fr" TEXT NOT NULL,
    "legal_basis" TEXT,
    "source_url" TEXT,
    "verified_at" TIMESTAMPTZ(6) NOT NULL,
    "verification" "M5Verification" NOT NULL,
    "supersedes_id" UUID,
    "search_record_id" UUID,
    "imported_from" TEXT,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m5_reference_fact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_authority_question" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "contact" TEXT,
    "question" TEXT NOT NULL,
    "status" "M5QuestionStatus" NOT NULL DEFAULT 'draft',
    "sent_at" TIMESTAMPTZ(6),
    "answered_at" TIMESTAMPTZ(6),
    "answer_summary" TEXT,
    "answer_document_id" UUID,
    "blocking_milestone_ids" UUID[],

    CONSTRAINT "m5_authority_question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_search_record_detail" (
    "id" UUID NOT NULL,
    "search_record_id" UUID NOT NULL,
    "source_detail" TEXT NOT NULL,
    "query_text" TEXT NOT NULL,
    "query_params" JSONB,
    "endpoint_url" TEXT,
    "performed_by" TEXT NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "response_sha256" TEXT,
    "response_object_key" TEXT,
    "result_summary" TEXT NOT NULL,
    "conclusion" TEXT,
    "legacy" BOOLEAN NOT NULL DEFAULT false,
    "imported_from" TEXT,
    "imported_sha256" TEXT,
    "verification" "M5Verification" NOT NULL DEFAULT 'to_confirm',

    CONSTRAINT "m5_search_record_detail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_search_result_item" (
    "id" UUID NOT NULL,
    "detail_id" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "external_ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "verdict" TEXT,

    CONSTRAINT "m5_search_result_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_legacy_import" (
    "id" UUID NOT NULL,
    "file_path" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "mapping_version" TEXT NOT NULL,
    "import_batch_id" UUID,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "finished_at" TIMESTAMPTZ(6),
    "counts" JSONB NOT NULL,
    "anomalies" JSONB NOT NULL,

    CONSTRAINT "m5_legacy_import_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_npv_run" (
    "id" UUID NOT NULL,
    "model_version" TEXT NOT NULL,
    "is_reference" BOOLEAN NOT NULL DEFAULT false,
    "trigger_milestone_id" UUID,
    "inputs" JSONB NOT NULL,
    "outputs" JSONB NOT NULL,
    "base_npv" DECIMAL(8,2) NOT NULL,
    "delta_vs_reference" DECIMAL(8,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,

    CONSTRAINT "m5_npv_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_kpi_snapshot" (
    "id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(6) NOT NULL,
    "kpi_code" TEXT NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "unit" TEXT NOT NULL,
    "details" JSONB,

    CONSTRAINT "m5_kpi_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m5_monthly_report" (
    "id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "status" "M5ReportStatus" NOT NULL DEFAULT 'draft',
    "document_id" UUID NOT NULL,
    "npv_run_id" UUID NOT NULL,
    "snapshot_at" TIMESTAMPTZ(6) NOT NULL,
    "document_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m5_monthly_report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m5_authorization_detail_authorization_id_key" ON "m5_authorization_detail"("authorization_id");

-- CreateIndex
CREATE INDEX "m5_authorization_detail_subtype_status_idx" ON "m5_authorization_detail"("subtype", "status");

-- CreateIndex
CREATE UNIQUE INDEX "m5_service_standard_code_version_key" ON "m5_service_standard"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "m5_fee_schedule_code_version_key" ON "m5_fee_schedule"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "m5_baseline_scenario_version_key" ON "m5_baseline"("scenario", "version");

-- CreateIndex
CREATE UNIQUE INDEX "m5_milestone_baseline_id_plan_code_key" ON "m5_milestone"("baseline_id", "plan_code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_recurring_obligation_code_key" ON "m5_recurring_obligation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_diligence_item_deal_id_item_code_key" ON "m5_diligence_item"("deal_id", "item_code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_source_code_key" ON "m5_source"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_generic_under_review_row_hash_key" ON "m5_generic_under_review"("row_hash");

-- CreateIndex
CREATE UNIQUE INDEX "m5_patent_listing_drug_id_form_id_patent_number_key" ON "m5_patent_listing"("drug_id", "form_id", "patent_number");

-- CreateIndex
CREATE UNIQUE INDEX "m5_data_protection_entry_submission_number_innovative_drug_key" ON "m5_data_protection_entry"("submission_number", "innovative_drug");

-- CreateIndex
CREATE UNIQUE INDEX "m5_alert_dedup_key_key" ON "m5_alert"("dedup_key");

-- CreateIndex
CREATE UNIQUE INDEX "m5_regulatory_item_source_id_external_id_content_hash_key" ON "m5_regulatory_item"("source_id", "external_id", "content_hash");

-- CreateIndex
CREATE UNIQUE INDEX "m5_reference_fact_code_version_key" ON "m5_reference_fact"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "m5_authority_question_code_key" ON "m5_authority_question"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_search_record_detail_search_record_id_key" ON "m5_search_record_detail"("search_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "m5_legacy_import_file_path_sha256_mapping_version_key" ON "m5_legacy_import"("file_path", "sha256", "mapping_version");

-- CreateIndex
CREATE UNIQUE INDEX "m5_kpi_snapshot_taken_at_kpi_code_key" ON "m5_kpi_snapshot"("taken_at", "kpi_code");

-- CreateIndex
CREATE UNIQUE INDEX "m5_monthly_report_period_key" ON "m5_monthly_report"("period");

-- AddForeignKey
ALTER TABLE "m5_authorization_presentation" ADD CONSTRAINT "m5_authorization_presentation_authorization_detail_id_fkey" FOREIGN KEY ("authorization_detail_id") REFERENCES "m5_authorization_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_clock_event" ADD CONSTRAINT "m5_clock_event_authorization_detail_id_fkey" FOREIGN KEY ("authorization_detail_id") REFERENCES "m5_authorization_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_milestone" ADD CONSTRAINT "m5_milestone_baseline_id_fkey" FOREIGN KEY ("baseline_id") REFERENCES "m5_baseline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_milestone_dependency" ADD CONSTRAINT "m5_milestone_dependency_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "m5_milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_milestone_dependency" ADD CONSTRAINT "m5_milestone_dependency_depends_on_id_fkey" FOREIGN KEY ("depends_on_id") REFERENCES "m5_milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_deal_contact" ADD CONSTRAINT "m5_deal_contact_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "m5_licensor_deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_diligence_item" ADD CONSTRAINT "m5_diligence_item_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "m5_licensor_deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_external_change" ADD CONSTRAINT "m5_external_change_drug_code_fkey" FOREIGN KEY ("drug_code") REFERENCES "m5_external_drug_product"("drug_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m5_search_result_item" ADD CONSTRAINT "m5_search_result_item_detail_id_fkey" FOREIGN KEY ("detail_id") REFERENCES "m5_search_record_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Partie 2 (SQL brut) : clés étrangères vers core (suffixe _xfk), contrôles, suppression logique.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (absentes du schéma Prisma, CLAUDE.md §3)
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_authorization_id_xfk"
    FOREIGN KEY ("authorization_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_licensor_partner_id_xfk"
    FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_authorization_presentation" ADD CONSTRAINT "m5_authorization_presentation_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_clock_event" ADD CONSTRAINT "m5_clock_event_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_proposed_by_id_xfk"
    FOREIGN KEY ("proposed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_verified_by_id_xfk"
    FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_proposed_by_id_xfk"
    FOREIGN KEY ("proposed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_verified_by_id_xfk"
    FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_baseline" ADD CONSTRAINT "m5_baseline_signature_doc_version_id_xfk"
    FOREIGN KEY ("signature_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_milestone" ADD CONSTRAINT "m5_milestone_authorization_detail_id_xfk"
    FOREIGN KEY ("authorization_detail_id") REFERENCES "m5_authorization_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_milestone" ADD CONSTRAINT "m5_milestone_owner_person_id_xfk"
    FOREIGN KEY ("owner_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_milestone_snapshot" ADD CONSTRAINT "m5_milestone_snapshot_milestone_id_xfk"
    FOREIGN KEY ("milestone_id") REFERENCES "m5_milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_recurring_obligation" ADD CONSTRAINT "m5_recurring_obligation_authorization_detail_id_xfk"
    FOREIGN KEY ("authorization_detail_id") REFERENCES "m5_authorization_detail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_agreement_document_id_xfk"
    FOREIGN KEY ("agreement_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_loa_document_id_xfk"
    FOREIGN KEY ("loa_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_owner_user_id_xfk"
    FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_bdpp_verified_search_id_xfk"
    FOREIGN KEY ("bdpp_verified_search_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_diligence_item" ADD CONSTRAINT "m5_diligence_item_evidence_document_id_xfk"
    FOREIGN KEY ("evidence_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_ingestion_run" ADD CONSTRAINT "m5_ingestion_run_source_id_xfk"
    FOREIGN KEY ("source_id") REFERENCES "m5_source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_ingestion_run" ADD CONSTRAINT "m5_ingestion_run_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_external_change" ADD CONSTRAINT "m5_external_change_run_id_xfk"
    FOREIGN KEY ("run_id") REFERENCES "m5_ingestion_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_watchlist_entry" ADD CONSTRAINT "m5_watchlist_entry_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_watchlist_entry" ADD CONSTRAINT "m5_watchlist_entry_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_alert" ADD CONSTRAINT "m5_alert_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_alert" ADD CONSTRAINT "m5_alert_deal_id_xfk"
    FOREIGN KEY ("deal_id") REFERENCES "m5_licensor_deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_alert" ADD CONSTRAINT "m5_alert_triaged_by_id_xfk"
    FOREIGN KEY ("triaged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_alert" ADD CONSTRAINT "m5_alert_task_id_xfk"
    FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_regulatory_item" ADD CONSTRAINT "m5_regulatory_item_source_id_xfk"
    FOREIGN KEY ("source_id") REFERENCES "m5_source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_regulatory_item" ADD CONSTRAINT "m5_regulatory_item_assessed_by_id_xfk"
    FOREIGN KEY ("assessed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_regulatory_item" ADD CONSTRAINT "m5_regulatory_item_review_doc_version_id_xfk"
    FOREIGN KEY ("review_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_regulatory_item_task" ADD CONSTRAINT "m5_regulatory_item_task_regulatory_item_id_xfk"
    FOREIGN KEY ("regulatory_item_id") REFERENCES "m5_regulatory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_regulatory_item_task" ADD CONSTRAINT "m5_regulatory_item_task_task_id_xfk"
    FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_reference_fact" ADD CONSTRAINT "m5_reference_fact_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_reference_fact" ADD CONSTRAINT "m5_reference_fact_supersedes_id_xfk"
    FOREIGN KEY ("supersedes_id") REFERENCES "m5_reference_fact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_authority_question" ADD CONSTRAINT "m5_authority_question_answer_document_id_xfk"
    FOREIGN KEY ("answer_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_search_record_detail" ADD CONSTRAINT "m5_search_record_detail_search_record_id_xfk"
    FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_legacy_import" ADD CONSTRAINT "m5_legacy_import_import_batch_id_xfk"
    FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_npv_run" ADD CONSTRAINT "m5_npv_run_trigger_milestone_id_xfk"
    FOREIGN KEY ("trigger_milestone_id") REFERENCES "m5_milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_npv_run_id_xfk"
    FOREIGN KEY ("npv_run_id") REFERENCES "m5_npv_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_authority_chk"
    CHECK ("authority" IN ('HC_PDD', 'HC_OCS', 'HC_ROEB', 'RAMQ', 'INESSS', 'pCPA'));
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_clock_chk"
    CHECK ("clock_stopped_days" >= 0);
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_fee_chk"
    CHECK (("fee_expected_cad" IS NULL OR "fee_expected_cad" >= 0)
       AND ("fee_invoiced_cad" IS NULL OR "fee_invoiced_cad" >= 0));
ALTER TABLE "m5_authorization_detail" ADD CONSTRAINT "m5_authorization_detail_deleted_chk"
    CHECK ("deleted_at" IS NULL OR length(btrim(coalesce("deleted_reason", ''))) > 0);
ALTER TABLE "m5_clock_event" ADD CONSTRAINT "m5_clock_event_kind_chk"
    CHECK ("kind" IN ('stop', 'resume', 'info_request', 'response', 'anc', 'intent_to_refuse'));
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_chk"
    CHECK ("version" >= 1 AND "total_days" > 0
       AND ("effective_to" IS NULL OR "effective_to" > "effective_from")
       AND ("performance_target_pct" IS NULL OR "performance_target_pct" BETWEEN 0 AND 100)
       AND "start_event" IN ('acknowledged', 'complete_application', 'submitted', 'received'));
-- Double vérification (REQ-M5-028) : la 2e personne diffère de l'auteur.
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_four_eyes_chk"
    CHECK ("verified_by_id" IS NULL OR ("verified_by_id" <> "proposed_by_id" AND "verified_at" IS NOT NULL));
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_chk"
    CHECK ("version" >= 1 AND "amount_cad" >= 0
       AND ("effective_to" IS NULL OR "effective_to" > "effective_from")
       AND "sme_reduction_pct" BETWEEN 0 AND 100 AND "credit_if_std_missed" BETWEEN 0 AND 100
       AND "unit" IN ('per_submission', 'per_din_year', 'per_installation', 'per_building_year', 'per_certificate', 'none'));
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_four_eyes_chk"
    CHECK ("verified_by_id" IS NULL OR ("verified_by_id" <> "proposed_by_id" AND "verified_at" IS NOT NULL));
ALTER TABLE "m5_baseline" ADD CONSTRAINT "m5_baseline_chk"
    CHECK ("version" >= 1 AND ("status" <> 'frozen' OR "frozen_at" IS NOT NULL));
-- Une seule référence gelée par scénario (§3.3).
CREATE UNIQUE INDEX "m5_baseline_one_frozen_per_scenario" ON "m5_baseline" ("scenario") WHERE "status" = 'frozen';
ALTER TABLE "m5_milestone" ADD CONSTRAINT "m5_milestone_chk"
    CHECK (("actual_end_date" IS NULL OR "actual_start_date" IS NULL OR "actual_end_date" >= "actual_start_date")
       AND ("deleted_at" IS NULL OR length(btrim(coalesce("deleted_reason", ''))) > 0));
ALTER TABLE "m5_milestone_dependency" ADD CONSTRAINT "m5_milestone_dependency_self_chk"
    CHECK ("milestone_id" <> "depends_on_id");
ALTER TABLE "m5_licensor_deal" ADD CONSTRAINT "m5_licensor_deal_chk"
    CHECK ("priority" BETWEEN 1 AND 5
       AND ("stage" <> 'abandoned' OR length(btrim(coalesce("abandon_reason", ''))) > 0)
       AND ("stage" NOT IN ('agreement_signed', 'loa_received') OR "agreement_document_id" IS NOT NULL)
       AND ("stage" <> 'loa_received' OR "loa_document_id" IS NOT NULL)
       AND ("deleted_at" IS NULL OR length(btrim(coalesce("deleted_reason", ''))) > 0));
-- PII chiffrées (§5.2) : aucune valeur en clair (enveloppe `pii:` de PiiCrypto, M0).
ALTER TABLE "m5_deal_contact" ADD CONSTRAINT "m5_deal_contact_pii_encrypted_chk"
    CHECK ("full_name" LIKE 'pii:%'
       AND ("email" IS NULL OR "email" LIKE 'pii:%')
       AND ("phone" IS NULL OR "phone" LIKE 'pii:%'));
ALTER TABLE "m5_diligence_item" ADD CONSTRAINT "m5_diligence_item_status_chk"
    CHECK ("status" IN ('todo', 'in_progress', 'ok', 'issue', 'n_a'));
ALTER TABLE "m5_source" ADD CONSTRAINT "m5_source_code_chk" CHECK ("code" ~ '^S[0-9]{2}$');
ALTER TABLE "m5_ingestion_run" ADD CONSTRAINT "m5_ingestion_run_chk"
    CHECK ("trigger" IN ('schedule', 'manual', 'upload', 'backfill')
       AND cardinality("raw_object_keys") = cardinality("raw_sha256"));
ALTER TABLE "m5_watchlist_entry" ADD CONSTRAINT "m5_watchlist_entry_chk"
    CHECK ("kind" IN ('ingredient', 'company', 'din', 'atc', 'keyword')
       AND "role" IN ('our_molecule', 'licensor', 'competitor', 'biomed_din'));
ALTER TABLE "m5_alert" ADD CONSTRAINT "m5_alert_dismiss_chk"
    CHECK ("status" <> 'dismissed' OR length(btrim(coalesce("decision_reason", ''))) > 0);
ALTER TABLE "m5_regulatory_item" ADD CONSTRAINT "m5_regulatory_item_score_chk"
    CHECK (("scope" IS NULL OR "scope" BETWEEN 0 AND 3) AND ("nature" IS NULL OR "nature" BETWEEN 1 AND 3)
       AND ("urgency" IS NULL OR "urgency" BETWEEN 0 AND 1) AND ("score" IS NULL OR "score" BETWEEN 0 AND 7)
       AND ("deleted_at" IS NULL OR length(btrim(coalesce("deleted_reason", ''))) > 0));
ALTER TABLE "m5_reference_fact" ADD CONSTRAINT "m5_reference_fact_chk"
    CHECK ("version" >= 1 AND ("deleted_at" IS NULL OR length(btrim(coalesce("deleted_reason", ''))) > 0));
ALTER TABLE "m5_search_record_detail" ADD CONSTRAINT "m5_search_record_detail_chk"
    CHECK (("response_sha256" IS NULL OR "response_sha256" ~ '^[0-9a-f]{64}$')
       AND ("imported_sha256" IS NULL OR "imported_sha256" ~ '^[0-9a-f]{64}$'));
ALTER TABLE "m5_legacy_import" ADD CONSTRAINT "m5_legacy_import_sha_chk" CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m5_kpi_snapshot" ADD CONSTRAINT "m5_kpi_snapshot_code_chk" CHECK ("kpi_code" ~ '^[A-Z0-9_]+$');
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_period_chk"
    CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- 2.3 Aucune suppression physique des enregistrements réglementés (CLAUDE.md §2) ; ajout seulement
--     pour les registres de recherche, d'exécution de VAN et d'instantanés.
CREATE OR REPLACE FUNCTION m5_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'M5 : suppression physique interdite sur % (suppression logique seulement)', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;
CREATE OR REPLACE FUNCTION m5_forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'M5 : % est en ajout seulement', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'm5_authorization_detail', 'm5_clock_event', 'm5_service_standard', 'm5_fee_schedule',
    'm5_baseline', 'm5_milestone', 'm5_milestone_snapshot', 'm5_licensor_deal', 'm5_alert',
    'm5_ingestion_run', 'm5_external_change', 'm5_regulatory_item', 'm5_reference_fact',
    'm5_authority_question', 'm5_search_record_detail', 'm5_search_result_item', 'm5_legacy_import',
    'm5_npv_run', 'm5_kpi_snapshot', 'm5_monthly_report'
  ] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION m5_forbid_delete()',
                   t || '_no_delete', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY[
    'm5_clock_event', 'm5_milestone_snapshot', 'm5_external_change', 'm5_search_record_detail',
    'm5_search_result_item', 'm5_npv_run', 'm5_kpi_snapshot'
  ] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION m5_forbid_update()',
                   t || '_append_only', t);
  END LOOP;
END;
$$;
