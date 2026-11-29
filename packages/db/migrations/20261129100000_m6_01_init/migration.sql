-- Migration du lot M6-01 (propriété M6) : soumissions, paquets, transmissions, accusés, canaux.
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M6 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, index partiel, immuabilité.

-- CreateEnum
CREATE TYPE "M6DossierFormat" AS ENUM ('ectd', 'non_ectd');

-- CreateEnum
CREATE TYPE "M6DossierKind" AS ENUM ('human_drug', 'master_file', 'clinical_trial', 'other');

-- CreateEnum
CREATE TYPE "M6Channel" AS ENUM ('cesg_as2', 'cesg_usp', 'cesg_api', 'cvp_as2', 'email', 'portal', 'fax', 'mail', 'physical_media');

-- CreateEnum
CREATE TYPE "M6Mode" AS ENUM ('direct', 'package');

-- CreateEnum
CREATE TYPE "M6Environment" AS ENUM ('test', 'production');

-- CreateEnum
CREATE TYPE "M6PackageStatus" AS ENUM ('draft', 'assembling', 'assembled', 'validating', 'validation_failed', 'validated', 'signed', 'superseded');

-- CreateEnum
CREATE TYPE "M6TransmissionStatus" AS ENUM ('queued', 'sending', 'failed_transport', 'sent_awaiting_mdn', 'mdn_received', 'gateway_ack', 'hc_receipt_received', 'hc_validation_failed', 'accepted', 'rejected', 'manual_pending', 'manual_recorded', 'cancelled');

-- CreateEnum
CREATE TYPE "M6AckType" AS ENUM ('as2_mdn', 'fda_ack', 'hc_ack_receipt', 'hc_validation_report', 'e2b_ack', 'email_auto_reply', 'portal_confirmation', 'fax_report', 'courier_receipt', 'other');

-- CreateEnum
CREATE TYPE "M6Severity" AS ENUM ('error', 'warning', 'info');

-- CreateEnum
CREATE TYPE "M6EnrollmentKind" AS ENUM ('fda_esg_account_test', 'fda_esg_account_prod', 'fda_lnr', 'hc_rep_company_id', 'tpmo_e2b_test', 'tpmo_e2b_prod', 'ocs_csps_portal', 'ocs_email_confirmed', 'shortages_site', 'inesss_portal', 'ramq_contacts', 'pcpa_contacts', 'fax_provider', 'shared_mailbox', 'hpfb_esign_policy', 'guidance_documents_received');

-- CreateEnum
CREATE TYPE "M6EnrollmentStatus" AS ENUM ('not_started', 'in_progress', 'test_passed', 'production', 'suspended', 'expired');

-- CreateEnum
CREATE TYPE "M6ContactRole" AS ENUM ('regulatory_primary', 'regulatory_alternate', 'pv_primary', 'pv_alternate', 'billing', 'ocs_official_individual', 'qp_rsd', 'esg_administrator', 'inesss_access_manager', 'shortages_poster', 'other');

-- CreateEnum
CREATE TYPE "M6ProofKind" AS ENUM ('eml', 'email_headers', 'auto_reply', 'portal_confirmation_pdf', 'portal_screenshot', 'fax_report', 'courier_tracking', 'manual_note');

-- CreateTable
CREATE TABLE "m6_company_profile" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "hc_company_id" TEXT,
    "rep_co_document_version_id" UUID,
    "rep_co_last_sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m6_company_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_regulatory_contact" (
    "id" UUID NOT NULL,
    "company_profile_id" UUID NOT NULL,
    "person_id" UUID,
    "role" "M6ContactRole" NOT NULL,
    "authority" TEXT,
    "full_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "fax" TEXT,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_to" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m6_regulatory_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_dossier" (
    "id" UUID NOT NULL,
    "dossier_code" TEXT NOT NULL,
    "format" "M6DossierFormat" NOT NULL,
    "kind" "M6DossierKind" NOT NULL,
    "product_id" UUID,
    "last_sequence" INTEGER,
    "next_sequence" INTEGER,
    "converted_from_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m6_dossier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_dossier_id_request" (
    "id" UUID NOT NULL,
    "product_id" UUID,
    "planned_filing_date" DATE NOT NULL,
    "request_doc_version_id" UUID,
    "sent_submission_id" UUID,
    "assigned_dossier_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m6_dossier_id_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_submission_request" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "source_module" TEXT NOT NULL,
    "source_ref" TEXT NOT NULL,
    "request_sha256" CHAR(64) NOT NULL,
    "source_entity" JSONB,
    "icsr_message_id" UUID,
    "submitted_signature_id" UUID,
    "delivery_mode" "M6Mode" NOT NULL DEFAULT 'package',
    "requested_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m6_submission_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_submission_package" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "package_version" INTEGER NOT NULL,
    "dossier_id" UUID,
    "format" "M6DossierFormat",
    "sequence" TEXT,
    "regulatory_activity_type" TEXT,
    "transaction_description" TEXT,
    "rep_rt_file_ref" TEXT,
    "rep_pi_file_ref" TEXT,
    "rep_template_version" TEXT,
    "top_level_folder" TEXT,
    "zip_ref" TEXT,
    "tar_gz_ref" TEXT,
    "archive_sha256" CHAR(64),
    "manifest_sha256" CHAR(64),
    "total_bytes" BIGINT NOT NULL DEFAULT 0,
    "file_count" INTEGER NOT NULL DEFAULT 0,
    "status" "M6PackageStatus" NOT NULL DEFAULT 'draft',
    "manifest_document_version_id" UUID,
    "signature_id" UUID,
    "locked_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m6_submission_package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_package_file" (
    "id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "relative_path" VARCHAR(200) NOT NULL,
    "file_name" VARCHAR(64) NOT NULL,
    "bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "md5" CHAR(32) NOT NULL,
    "mime" TEXT NOT NULL,
    "file_ref" TEXT,
    "source_document_version_id" UUID,
    "source_attachment_id" UUID,
    "pdf_version" TEXT,
    "page_count" INTEGER,
    "has_bookmarks" BOOLEAN,
    "is_searchable" BOOLEAN,

    CONSTRAINT "m6_package_file_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_validation_run" (
    "id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "ruleset_code" TEXT NOT NULL,
    "ruleset_version" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "finished_at" TIMESTAMPTZ(6),
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "warning_count" INTEGER NOT NULL DEFAULT 0,
    "result" TEXT NOT NULL,
    "report_document_version_id" UUID,

    CONSTRAINT "m6_validation_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_validation_finding" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "rule_code" TEXT NOT NULL,
    "severity" "M6Severity" NOT NULL,
    "file_path" TEXT,
    "message_key" TEXT NOT NULL,
    "message_params" JSONB,
    "accepted_by_id" UUID,
    "accepted_reason" TEXT,

    CONSTRAINT "m6_validation_finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_channel_config" (
    "id" UUID NOT NULL,
    "channel" "M6Channel" NOT NULL,
    "authority" TEXT NOT NULL,
    "environment" "M6Environment" NOT NULL,
    "mode" "M6Mode" NOT NULL DEFAULT 'package',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "endpoint_url" TEXT,
    "as2_local_id" TEXT,
    "as2_partner_id" TEXT,
    "routing_headers" JSONB,
    "certificate_id" UUID,
    "partner_certificate_id" UUID,
    "recipients" JSONB,
    "portal_url" TEXT,
    "validation_record_id" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "qa_approved_by_id" UUID,
    "qa_approved_at" TIMESTAMPTZ(6),
    "health_status" TEXT NOT NULL DEFAULT 'unknown',
    "last_health_check_at" TIMESTAMPTZ(6),

    CONSTRAINT "m6_channel_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_certificate" (
    "id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "environment" "M6Environment" NOT NULL,
    "subject_dn" TEXT NOT NULL,
    "issuer_dn" TEXT NOT NULL,
    "serial_number" TEXT NOT NULL,
    "fingerprint_sha256" CHAR(64) NOT NULL,
    "not_before" TIMESTAMPTZ(6) NOT NULL,
    "not_after" TIMESTAMPTZ(6) NOT NULL,
    "key_vault_ref" TEXT,
    "public_cert_ref" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',

    CONSTRAINT "m6_certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_transmission" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "package_id" UUID,
    "dossier_id" UUID,
    "channel" "M6Channel" NOT NULL,
    "environment" "M6Environment" NOT NULL,
    "mode" "M6Mode" NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "idempotency_key" TEXT NOT NULL,
    "status" "M6TransmissionStatus" NOT NULL DEFAULT 'queued',
    "queued_at" TIMESTAMPTZ(6) NOT NULL,
    "sent_at" TIMESTAMPTZ(6),
    "message_id" TEXT,
    "mic" TEXT,
    "e2b_batch_number" TEXT,
    "core_id" TEXT,
    "hc_official_receipt_at" TIMESTAMPTZ(6),
    "deemed_receipt_date" DATE,
    "last_error_code" TEXT,
    "next_retry_at" TIMESTAMPTZ(6),
    "initiated_by_id" UUID NOT NULL,
    "fallback_of_id" UUID,
    "outage_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m6_transmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_acknowledgement" (
    "id" UUID NOT NULL,
    "transmission_id" UUID,
    "type" "M6AckType" NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "raw_ref" TEXT NOT NULL,
    "raw_sha256" CHAR(64) NOT NULL,
    "parsed" JSONB NOT NULL,
    "message_id" TEXT,
    "core_id" TEXT,
    "official_timestamp" TIMESTAMPTZ(6),
    "ack_code" TEXT,
    "match_method" TEXT,
    "matched_by_id" UUID,

    CONSTRAINT "m6_acknowledgement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_delivery_proof" (
    "id" UUID NOT NULL,
    "transmission_id" UUID NOT NULL,
    "kind" "M6ProofKind" NOT NULL,
    "file_ref" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "confirmation_number" TEXT,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "captured_by_id" UUID NOT NULL,

    CONSTRAINT "m6_delivery_proof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_channel_outage" (
    "id" UUID NOT NULL,
    "channel" "M6Channel" NOT NULL,
    "authority" TEXT,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),
    "source" TEXT NOT NULL,
    "declared_by_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "external_ref" TEXT,

    CONSTRAINT "m6_channel_outage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_external_enrollment" (
    "id" UUID NOT NULL,
    "kind" "M6EnrollmentKind" NOT NULL,
    "environment" "M6Environment",
    "status" "M6EnrollmentStatus" NOT NULL DEFAULT 'not_started',
    "owner_person_id" UUID,
    "started_at" TIMESTAMPTZ(6),
    "test_passed_at" TIMESTAMPTZ(6),
    "production_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "evidence_document_ids" UUID[],
    "notes" TEXT,

    CONSTRAINT "m6_external_enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m6_reconciliation" (
    "id" UUID NOT NULL,
    "run_at" TIMESTAMPTZ(6) NOT NULL,
    "period_from" TIMESTAMPTZ(6) NOT NULL,
    "period_to" TIMESTAMPTZ(6) NOT NULL,
    "checked_count" INTEGER NOT NULL,
    "anomalies" JSONB NOT NULL,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),

    CONSTRAINT "m6_reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m6_company_profile_organization_id_key" ON "m6_company_profile"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "m6_company_profile_hc_company_id_key" ON "m6_company_profile"("hc_company_id");

-- CreateIndex
CREATE INDEX "m6_regulatory_contact_role_authority_idx" ON "m6_regulatory_contact"("role", "authority");

-- CreateIndex
CREATE UNIQUE INDEX "m6_dossier_dossier_code_key" ON "m6_dossier"("dossier_code");

-- CreateIndex
CREATE INDEX "m6_dossier_product_id_idx" ON "m6_dossier"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "m6_submission_request_submission_id_key" ON "m6_submission_request"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "m6_submission_request_source_module_source_ref_key" ON "m6_submission_request"("source_module", "source_ref");

-- CreateIndex
CREATE INDEX "m6_submission_package_dossier_id_sequence_idx" ON "m6_submission_package"("dossier_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "m6_submission_package_submission_id_package_version_key" ON "m6_submission_package"("submission_id", "package_version");

-- CreateIndex
CREATE UNIQUE INDEX "m6_package_file_package_id_relative_path_key" ON "m6_package_file"("package_id", "relative_path");

-- CreateIndex
CREATE UNIQUE INDEX "m6_channel_config_channel_authority_environment_key" ON "m6_channel_config"("channel", "authority", "environment");

-- CreateIndex
CREATE UNIQUE INDEX "m6_certificate_fingerprint_sha256_key" ON "m6_certificate"("fingerprint_sha256");

-- CreateIndex
CREATE UNIQUE INDEX "m6_transmission_idempotency_key_key" ON "m6_transmission"("idempotency_key");

-- CreateIndex
CREATE INDEX "m6_transmission_submission_id_idx" ON "m6_transmission"("submission_id");

-- CreateIndex
CREATE INDEX "m6_transmission_status_channel_idx" ON "m6_transmission"("status", "channel");

-- CreateIndex
CREATE INDEX "m6_transmission_message_id_idx" ON "m6_transmission"("message_id");

-- CreateIndex
CREATE INDEX "m6_transmission_core_id_idx" ON "m6_transmission"("core_id");

-- CreateIndex
CREATE INDEX "m6_transmission_e2b_batch_number_idx" ON "m6_transmission"("e2b_batch_number");

-- CreateIndex
CREATE INDEX "m6_acknowledgement_message_id_idx" ON "m6_acknowledgement"("message_id");

-- CreateIndex
CREATE INDEX "m6_acknowledgement_core_id_idx" ON "m6_acknowledgement"("core_id");

-- CreateIndex
CREATE UNIQUE INDEX "m6_external_enrollment_kind_environment_key" ON "m6_external_enrollment"("kind", "environment");

-- AddForeignKey
ALTER TABLE "m6_regulatory_contact" ADD CONSTRAINT "m6_regulatory_contact_company_profile_id_fkey" FOREIGN KEY ("company_profile_id") REFERENCES "m6_company_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_dossier_id_fkey" FOREIGN KEY ("dossier_id") REFERENCES "m6_dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_package_file" ADD CONSTRAINT "m6_package_file_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "m6_submission_package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_validation_run" ADD CONSTRAINT "m6_validation_run_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "m6_submission_package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_validation_finding" ADD CONSTRAINT "m6_validation_finding_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "m6_validation_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "m6_submission_package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_acknowledgement" ADD CONSTRAINT "m6_acknowledgement_transmission_id_fkey" FOREIGN KEY ("transmission_id") REFERENCES "m6_transmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m6_delivery_proof" ADD CONSTRAINT "m6_delivery_proof_transmission_id_fkey" FOREIGN KEY ("transmission_id") REFERENCES "m6_transmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (suffixe _xfk : absentes du schéma Prisma) et entre
--     tables M6 sans relation Prisma (même suffixe, ignoré par le contrôle de dérive)
ALTER TABLE "m6_company_profile" ADD CONSTRAINT "m6_company_profile_organization_id_xfk"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_company_profile" ADD CONSTRAINT "m6_company_profile_rep_co_document_version_id_xfk"
    FOREIGN KEY ("rep_co_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_regulatory_contact" ADD CONSTRAINT "m6_regulatory_contact_person_id_xfk"
    FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier" ADD CONSTRAINT "m6_dossier_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier" ADD CONSTRAINT "m6_dossier_converted_from_id_xfk"
    FOREIGN KEY ("converted_from_id") REFERENCES "m6_dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier_id_request" ADD CONSTRAINT "m6_dossier_id_request_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier_id_request" ADD CONSTRAINT "m6_dossier_id_request_request_doc_version_id_xfk"
    FOREIGN KEY ("request_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier_id_request" ADD CONSTRAINT "m6_dossier_id_request_sent_submission_id_xfk"
    FOREIGN KEY ("sent_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_dossier_id_request" ADD CONSTRAINT "m6_dossier_id_request_assigned_dossier_id_xfk"
    FOREIGN KEY ("assigned_dossier_id") REFERENCES "m6_dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_submitted_signature_id_xfk"
    FOREIGN KEY ("submitted_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_requested_by_id_xfk"
    FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_manifest_document_version_id_xfk"
    FOREIGN KEY ("manifest_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_signature_id_xfk"
    FOREIGN KEY ("signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_created_by_id_xfk"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_package_file" ADD CONSTRAINT "m6_package_file_source_document_version_id_xfk"
    FOREIGN KEY ("source_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_package_file" ADD CONSTRAINT "m6_package_file_source_attachment_id_xfk"
    FOREIGN KEY ("source_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_validation_run" ADD CONSTRAINT "m6_validation_run_report_document_version_id_xfk"
    FOREIGN KEY ("report_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_validation_finding" ADD CONSTRAINT "m6_validation_finding_accepted_by_id_xfk"
    FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_certificate_id_xfk"
    FOREIGN KEY ("certificate_id") REFERENCES "m6_certificate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_partner_certificate_id_xfk"
    FOREIGN KEY ("partner_certificate_id") REFERENCES "m6_certificate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_approved_by_id_xfk"
    FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_qa_approved_by_id_xfk"
    FOREIGN KEY ("qa_approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_dossier_id_xfk"
    FOREIGN KEY ("dossier_id") REFERENCES "m6_dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_initiated_by_id_xfk"
    FOREIGN KEY ("initiated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_fallback_of_id_xfk"
    FOREIGN KEY ("fallback_of_id") REFERENCES "m6_transmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_outage_id_xfk"
    FOREIGN KEY ("outage_id") REFERENCES "m6_channel_outage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_acknowledgement" ADD CONSTRAINT "m6_acknowledgement_matched_by_id_xfk"
    FOREIGN KEY ("matched_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_delivery_proof" ADD CONSTRAINT "m6_delivery_proof_captured_by_id_xfk"
    FOREIGN KEY ("captured_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_channel_outage" ADD CONSTRAINT "m6_channel_outage_declared_by_id_xfk"
    FOREIGN KEY ("declared_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_external_enrollment" ADD CONSTRAINT "m6_external_enrollment_owner_person_id_xfk"
    FOREIGN KEY ("owner_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m6_reconciliation" ADD CONSTRAINT "m6_reconciliation_reviewed_by_id_xfk"
    FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "m6_dossier" ADD CONSTRAINT "m6_dossier_code_chk"
    CHECK ("dossier_code" ~ '^(e[0-9]{6}|[pdmvcq][0-9]{6}|f[0-9]{7})$');
ALTER TABLE "m6_dossier" ADD CONSTRAINT "m6_dossier_status_chk"
    CHECK ("status" IN ('active', 'requested', 'closed'));
ALTER TABLE "m6_dossier_id_request" ADD CONSTRAINT "m6_dossier_id_request_status_chk"
    CHECK ("status" IN ('draft', 'sent', 'assigned', 'cancelled'));
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_source_module_chk"
    CHECK ("source_module" IN ('m1', 'm2', 'm4', 'm5', 'm6', 'm7'));
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_source_ref_chk"
    CHECK ("source_ref" ~ '^[A-Za-z0-9][A-Za-z0-9._:/#-]*$' AND length("source_ref") <= 200);
ALTER TABLE "m6_submission_request" ADD CONSTRAINT "m6_submission_request_e2b_chk"
    CHECK (("icsr_message_id" IS NULL) = ("submitted_signature_id" IS NULL)
        AND ("icsr_message_id" IS NULL OR "source_module" = 'm1'));
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_version_chk"
    CHECK ("package_version" >= 1);
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_sequence_chk"
    CHECK ("sequence" IS NULL OR ("sequence" ~ '^[0-9]{4}$' AND "format" = 'ectd'));
ALTER TABLE "m6_submission_package" ADD CONSTRAINT "m6_submission_package_signed_chk"
    CHECK ("status" NOT IN ('signed', 'superseded') OR ("locked_at" IS NOT NULL AND "manifest_sha256" IS NOT NULL));
ALTER TABLE "m6_package_file" ADD CONSTRAINT "m6_package_file_hash_chk"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$' AND "md5" ~ '^[0-9a-f]{32}$' AND "bytes" >= 0);
ALTER TABLE "m6_validation_run" ADD CONSTRAINT "m6_validation_run_result_chk"
    CHECK ("result" IN ('pass', 'fail'));
ALTER TABLE "m6_validation_finding" ADD CONSTRAINT "m6_validation_finding_accept_chk"
    CHECK ("accepted_by_id" IS NULL OR ("severity" = 'warning' AND length(btrim(coalesce("accepted_reason", ''))) > 0));
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_direct_chk"
    CHECK ("mode" = 'package' OR ("validation_record_id" IS NOT NULL AND "approved_by_id" IS NOT NULL
        AND "qa_approved_by_id" IS NOT NULL AND "approved_by_id" <> "qa_approved_by_id"));
ALTER TABLE "m6_channel_config" ADD CONSTRAINT "m6_channel_config_health_chk"
    CHECK ("health_status" IN ('unknown', 'healthy', 'degraded', 'down'));
ALTER TABLE "m6_certificate" ADD CONSTRAINT "m6_certificate_purpose_chk"
    CHECK ("purpose" IN ('as2_own', 'as2_partner_fda', 'as2_partner_cvp', 'tls'));
ALTER TABLE "m6_certificate" ADD CONSTRAINT "m6_certificate_status_chk"
    CHECK ("status" IN ('active', 'pending', 'expired', 'revoked'));
ALTER TABLE "m6_certificate" ADD CONSTRAINT "m6_certificate_validity_chk"
    CHECK ("not_after" > "not_before");
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_attempt_chk"
    CHECK ("attempt" BETWEEN 1 AND 4);
ALTER TABLE "m6_transmission" ADD CONSTRAINT "m6_transmission_receipt_chk"
    CHECK ("status" NOT IN ('hc_receipt_received', 'hc_validation_failed') OR "hc_official_receipt_at" IS NOT NULL);
ALTER TABLE "m6_acknowledgement" ADD CONSTRAINT "m6_acknowledgement_match_chk"
    CHECK ("match_method" IS NULL OR "match_method" IN ('message_id', 'core_id', 'subject', 'manual'));
ALTER TABLE "m6_acknowledgement" ADD CONSTRAINT "m6_acknowledgement_code_chk"
    CHECK ("ack_code" IS NULL OR "ack_code" IN ('AA', 'AE', 'AR'));
ALTER TABLE "m6_channel_outage" ADD CONSTRAINT "m6_channel_outage_source_chk"
    CHECK ("source" IN ('monitoring', 'hc_notice', 'fda_notice', 'user'));

-- 2.3 Une seule transmission en vol par dossier (REQ-M6-010 ; index unique partiel) : en vol =
--     ni en file (`queued` attend son tour, scénario §13), ni terminale.
CREATE UNIQUE INDEX "m6_transmission_one_in_flight_per_dossier"
    ON "m6_transmission" ("dossier_id")
    WHERE "dossier_id" IS NOT NULL
      AND "status" NOT IN ('queued', 'hc_validation_failed', 'accepted', 'rejected', 'cancelled');

-- 2.4 Paquet signé immuable (WORM, REQ-M6-037) : seul le passage `signed` → `superseded` est
--     permis ; aucun fichier ajouté, modifié ou retiré d'un paquet verrouillé.
CREATE FUNCTION "m6_package_signed_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."locked_at" IS NOT NULL THEN
        IF NEW."status" = 'superseded' AND OLD."status" = 'signed'
           AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'M6_PACKAGE_LOCKED: paquet % signé, immuable', OLD."id" USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m6_package_signed_guard" BEFORE UPDATE ON "m6_submission_package"
    FOR EACH ROW EXECUTE FUNCTION "m6_package_signed_guard"();

CREATE FUNCTION "m6_package_file_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    pkg uuid := COALESCE(NEW."package_id", OLD."package_id");
BEGIN
    IF EXISTS (SELECT 1 FROM "m6_submission_package" p WHERE p."id" = pkg AND p."locked_at" IS NOT NULL) THEN
        RAISE EXCEPTION 'M6_PACKAGE_LOCKED: fichiers du paquet % immuables', pkg USING ERRCODE = 'P0001';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;
CREATE TRIGGER "m6_package_file_guard" BEFORE INSERT OR UPDATE OR DELETE ON "m6_package_file"
    FOR EACH ROW EXECUTE FUNCTION "m6_package_file_guard"();

-- 2.5 Aucune suppression physique des enregistrements réglementés (CLAUDE.md §2) ; demandes et
--     preuves en ajout seulement ; un accusé ne change que pour être rapproché une fois.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m6_company_profile', 'm6_regulatory_contact', 'm6_dossier',
        'm6_dossier_id_request', 'm6_submission_request', 'm6_submission_package', 'm6_package_file',
        'm6_validation_run', 'm6_validation_finding', 'm6_channel_config', 'm6_certificate',
        'm6_transmission', 'm6_acknowledgement', 'm6_delivery_proof', 'm6_channel_outage',
        'm6_external_enrollment', 'm6_reconciliation'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;

CREATE TRIGGER "m6_delivery_proof_append_only" BEFORE UPDATE ON "m6_delivery_proof"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m6_submission_request_append_only" BEFORE UPDATE ON "m6_submission_request"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();

CREATE FUNCTION "m6_acknowledgement_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."transmission_id" IS NULL AND NEW."transmission_id" IS NOT NULL
       AND (to_jsonb(NEW) - 'transmission_id' - 'match_method' - 'matched_by_id')
         = (to_jsonb(OLD) - 'transmission_id' - 'match_method' - 'matched_by_id') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: accusé % immuable (seul le rapprochement est permis)', OLD."id"
        USING ERRCODE = 'P0001';
END;
$$;
CREATE TRIGGER "m6_acknowledgement_guard" BEFORE UPDATE ON "m6_acknowledgement"
    FOR EACH ROW EXECUTE FUNCTION "m6_acknowledgement_guard"();
