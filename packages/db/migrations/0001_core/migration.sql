-- ============================================================================
-- Migration 0001_core — lot M0-04 « Schéma core.prisma v0 » (jalon C0)
-- Partie 1 : générée par `prisma migrate dev --create-only` depuis schema/core.prisma
--            (seule retouche : colonnes tsv_fr/tsv_en de search_entries rendues GENERATED).
-- Partie 2 (fin du fichier) : SQL brut (M0 §5.1, §5.2 « Migrations SQL brutes ») :
--            ajout seulement, REVOKE, rôle biovigil_app, CHECK, chaîne d'audit, numérotation.
-- Une migration fusionnée n'est jamais modifiée (03 §8.3) : corriger par une nouvelle migration.
-- ============================================================================

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "citext";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- [SQL brut M0-04] Configurations plein texte sans accents (M0 §5.2) : requises avant search_entries.
CREATE TEXT SEARCH CONFIGURATION biovigil_fr (COPY = pg_catalog.french);
ALTER TEXT SEARCH CONFIGURATION biovigil_fr
    ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem;
CREATE TEXT SEARCH CONFIGURATION biovigil_en (COPY = pg_catalog.english);
ALTER TEXT SEARCH CONFIGURATION biovigil_en
    ALTER MAPPING FOR hword, hword_part, word WITH unaccent, english_stem;

-- CreateEnum
CREATE TYPE "ModuleCode" AS ENUM ('m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('fr', 'en');

-- CreateEnum
CREATE TYPE "DocLanguage" AS ENUM ('fr', 'en', 'bilingual', 'other');

-- CreateEnum
CREATE TYPE "Confidentiality" AS ENUM ('internal', 'confidential', 'restricted_pii');

-- CreateEnum
CREATE TYPE "OrganizationRole" AS ENUM ('biomed', 'licensor', 'cmo', '3pl', 'cro', 'distributor', 'pv_vendor', 'hosting_provider', 'authority', 'other');

-- CreateEnum
CREATE TYPE "PartnerType" AS ENUM ('licensor', 'cmo', '3pl', 'cro', 'distributor', 'pv_vendor', 'hosting_provider', 'it_vendor');

-- CreateEnum
CREATE TYPE "AgreementKind" AS ENUM ('quality_agreement', 'sdea', 'licence', 'supply', 'service', 'data_processing', 'hosting');

-- CreateEnum
CREATE TYPE "RsdSchedule" AS ENUM ('annex1_narcotic', 'annex2_part1_controlled', 'annex2_part3_anabolic', 'targeted', 'restricted', 'none');

-- CreateEnum
CREATE TYPE "RsdSymbol" AS ENUM ('N', 'C', 'T', 'none');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('development', 'submitted', 'authorized', 'marketed', 'dormant', 'discontinued');

-- CreateEnum
CREATE TYPE "DinStatus" AS ENUM ('pending', 'assigned', 'marketed', 'dormant', 'cancelled');

-- CreateEnum
CREATE TYPE "AuthorizationType" AS ENUM ('din', 'noc', 'admin_submission', 'rsd_dealer_licence', 'del', 'import_permit', 'export_permit', 'ramq_listing', 'ramq_manufacturer_recognition', 'del_amendment', 'pcpa_tpf', 'inesss_evaluation', 'market_notification', 'right_to_sell', 'small_business_status');

-- CreateEnum
CREATE TYPE "AuthorizationStatus" AS ENUM ('draft', 'pending', 'active', 'suspended', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "RegulatoryRole" AS ENUM ('rp', 'qp', 'aqp', 'pv_head', 'pv_head_alternate', 'qa_head', 'privacy_officer', 'qhp');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('pending_activation', 'active', 'suspended', 'deactivated');

-- CreateEnum
CREATE TYPE "AuthEventType" AS ENUM ('login_success', 'login_failure', 'logout', 'session_timeout', 'reauth_success', 'reauth_failure', 'mfa_missing', 'token_refresh_failure');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('user', 'service', 'system');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('template', 'sop', 'policy', 'form', 'report', 'correspondence', 'evidence', 'publication', 'agreement', 'submission_package', 'validation_record', 'certificate', 'legacy', 'other');

-- CreateEnum
CREATE TYPE "DocumentOrigin" AS ENUM ('native', 'imported', 'generated');

-- CreateEnum
CREATE TYPE "DocumentLifecycle" AS ENUM ('active', 'pending_disposal', 'disposed');

-- CreateEnum
CREATE TYPE "DocumentVersionStatus" AS ENUM ('draft', 'in_review', 'approved', 'signed', 'submitted', 'superseded', 'obsolete');

-- CreateEnum
CREATE TYPE "ContentFormat" AS ENUM ('tiptap_json', 'binary');

-- CreateEnum
CREATE TYPE "RenditionFormat" AS ENUM ('docx', 'pdfa', 'pdf', 'xml', 'zip', 'text_extract', 'ocr_pdf', 'original');

-- CreateEnum
CREATE TYPE "SignatureMeaning" AS ENUM ('authored', 'reviewed', 'approved', 'submitted', 'acknowledged', 'witnessed');

-- CreateEnum
CREATE TYPE "SignatureTargetKind" AS ENUM ('document_version', 'entity_snapshot');

-- CreateEnum
CREATE TYPE "SignatureStepStatus" AS ENUM ('pending', 'signed', 'declined', 'cancelled');

-- CreateEnum
CREATE TYPE "RetentionTrigger" AS ENUM ('created', 'closed', 'superseded', 'product_discontinued', 'authorization_expired', 'custom');

-- CreateEnum
CREATE TYPE "RetentionEndAction" AS ENUM ('review', 'destroy', 'anonymize', 'keep_permanent');

-- CreateEnum
CREATE TYPE "DisposalStatus" AS ENUM ('proposed', 'under_review', 'approved', 'executed', 'rejected');

-- CreateEnum
CREATE TYPE "DeadlineStatus" AS ENUM ('open', 'met', 'missed', 'waived', 'superseded');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('open', 'in_progress', 'blocked', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('low', 'normal', 'high', 'critical');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('in_app', 'email');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent', 'failed', 'read');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('draft', 'ingesting', 'review', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ImportItemStatus" AS ENUM ('received', 'extracted', 'needs_review', 'confirmed', 'excluded', 'failed', 'duplicate');

-- CreateEnum
CREATE TYPE "SubmissionAuthority" AS ENUM ('HC_CV', 'HC_MHPD', 'HC_PDD', 'HC_OCS', 'HC_ROEB', 'HC_SHORTAGES', 'RAMQ', 'INESSS', 'pCPA', 'CAI');

-- CreateEnum
CREATE TYPE "SubmissionChannel" AS ENUM ('CESG_AS2', 'CESG_USP', 'CESG_API', 'CVP_AS2', 'email', 'portal', 'fax', 'mail', 'physical_media');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('draft', 'packaging', 'ready', 'queued', 'sent', 'acknowledged', 'rejected', 'cancelled');

-- CreateEnum
CREATE TYPE "SearchRecordSource" AS ENUM ('literature', 'bdpp', 'recalls', 'cv_database', 'web', 'foreign_authority', 'noc', 'gsur', 'patent_register', 'data_protection', 'shortages', 'gazette', 'regulatory_web', 'ramq', 'inesss', 'pcpa', 'internal_document');

-- CreateEnum
CREATE TYPE "ConfigChangeStatus" AS ENUM ('proposed', 'approved', 'applied', 'rejected');

-- CreateEnum
CREATE TYPE "ContractRequestStatus" AS ENUM ('proposed', 'accepted', 'rejected', 'released');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "legal_name" TEXT NOT NULL,
    "name_on_rsd_licence" TEXT,
    "neq" CHAR(10),
    "del_number" TEXT,
    "address" JSONB NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "province_code" VARCHAR(3),
    "roles" "OrganizationRole"[],
    "small_business_status_until" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "delete_reason" TEXT,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "partner_type" "PartnerType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_agreements" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "kind" "AgreementKind" NOT NULL,
    "document_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "substances" (
    "id" UUID NOT NULL,
    "inn_fr" TEXT NOT NULL,
    "inn_en" TEXT NOT NULL,
    "rsd_schedule" "RsdSchedule" NOT NULL,
    "symbol" "RsdSymbol" NOT NULL,
    "atc_code" VARCHAR(7),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "substances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "brand_name" TEXT NOT NULL,
    "dosage_form" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "sterile" BOOLEAN NOT NULL DEFAULT false,
    "storage_condition" TEXT,
    "licensor_partner_id" UUID,
    "status" "ProductStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_substances" (
    "product_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,

    CONSTRAINT "product_substances_pkey" PRIMARY KEY ("product_id","substance_id")
);

-- CreateTable
CREATE TABLE "product_presentations" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "strength" TEXT NOT NULL,
    "din" CHAR(8),
    "din_status" "DinStatus" NOT NULL,
    "market_date" DATE,
    "upc_gtin" VARCHAR(14),
    "units_per_pack" INTEGER,
    "substance_amount_per_unit_mg" DECIMAL(18,6),
    "base_unit" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "product_presentations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regulatory_authorizations" (
    "id" UUID NOT NULL,
    "type" "AuthorizationType" NOT NULL,
    "number" TEXT,
    "status" "AuthorizationStatus" NOT NULL,
    "holder_organization_id" UUID NOT NULL,
    "product_presentation_id" UUID,
    "issued_at" DATE,
    "expires_at" DATE,
    "conditions" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "regulatory_authorizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "persons" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "organization_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "title" TEXT,
    "work_email" CITEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "persons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person_regulatory_roles" (
    "id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "role" "RegulatoryRole" NOT NULL,
    "site_ref" TEXT,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "designation_document_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_regulatory_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "oidc_issuer" TEXT NOT NULL,
    "oidc_subject" TEXT NOT NULL,
    "email" CITEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "locale" "Locale" NOT NULL DEFAULT 'fr',
    "status" "UserStatus" NOT NULL DEFAULT 'pending_activation',
    "is_service_account" BOOLEAN NOT NULL DEFAULT false,
    "access_expires_at" TIMESTAMPTZ(6),
    "esign_declaration_version" TEXT,
    "esign_declaration_accepted_at" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deactivated_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "code" TEXT NOT NULL,
    "label_key" TEXT NOT NULL,
    "privileged" BOOLEAN NOT NULL DEFAULT false,
    "permissions" TEXT[],

    CONSTRAINT "roles_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "user_role_assignments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_code" TEXT NOT NULL,
    "scope_module" "ModuleCode",
    "scope_product_id" UUID,
    "valid_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMPTZ(6),
    "requested_by" UUID NOT NULL,
    "approved_by" UUID,
    "training_evidence_document_id" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,
    "revoke_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_events" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" "AuthEventType" NOT NULL,
    "user_id" UUID,
    "subject_hash" TEXT,
    "session_id" TEXT,
    "ip_address" INET,
    "user_agent" TEXT,
    "session_duration_sec" INTEGER,
    "detail" JSONB,

    CONSTRAINT "auth_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_sessions" (
    "id" UUID NOT NULL,
    "authority" TEXT NOT NULL,
    "inspector_user_ids" UUID[],
    "opened_by" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "items_provided" JSONB NOT NULL DEFAULT '[]',
    "closed_at" TIMESTAMPTZ(6),

    CONSTRAINT "inspection_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_objects" (
    "id" UUID NOT NULL,
    "bucket" TEXT NOT NULL,
    "object_key" TEXT NOT NULL,
    "object_version_id" TEXT,
    "size_bytes" BIGINT NOT NULL,
    "mime" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "worm_retain_until" TIMESTAMPTZ(6),
    "encryption_key_id" UUID,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purged_at" TIMESTAMPTZ(6),

    CONSTRAINT "file_objects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encryption_keys" (
    "id" UUID NOT NULL,
    "scope_module" "ModuleCode" NOT NULL,
    "scope_type" TEXT NOT NULL,
    "scope_id" UUID NOT NULL,
    "wrapped_key" BYTEA NOT NULL,
    "kek_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "destroyed_at" TIMESTAMPTZ(6),
    "destroyed_by_disposal_id" UUID,

    CONSTRAINT "encryption_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "owner_module" "ModuleCode" NOT NULL,
    "owner_type" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "mime" TEXT NOT NULL,
    "hash" CHAR(64) NOT NULL,
    "pii_flag" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "delete_reason" TEXT,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classification_nodes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "parent_id" UUID,
    "title_fr" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "default_retention_class" TEXT NOT NULL,
    "default_confidentiality" "Confidentiality" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "classification_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retention_classes" (
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title_fr" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "legal_basis" TEXT NOT NULL,
    "trigger" "RetentionTrigger" NOT NULL,
    "duration_years" INTEGER,
    "end_action" "RetentionEndAction" NOT NULL,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(6),

    CONSTRAINT "retention_classes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "module" "ModuleCode" NOT NULL,
    "language" "DocLanguage" NOT NULL,
    "confidentiality" "Confidentiality" NOT NULL,
    "origin" "DocumentOrigin" NOT NULL DEFAULT 'native',
    "classification_node_id" UUID NOT NULL,
    "retention_class_code" TEXT NOT NULL,
    "retention_starts_at" TIMESTAMPTZ(6),
    "retention_until" TIMESTAMPTZ(6),
    "legal_hold" BOOLEAN NOT NULL DEFAULT false,
    "lifecycle" "DocumentLifecycle" NOT NULL DEFAULT 'active',
    "owner_user_id" UUID NOT NULL,
    "template_document_id" UUID,
    "current_version_id" UUID,
    "effective_version_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "delete_reason" TEXT,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_links" (
    "document_id" UUID NOT NULL,
    "entity_module" "ModuleCode" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "link_role" TEXT NOT NULL DEFAULT 'subject',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_links_pkey" PRIMARY KEY ("document_id","entity_module","entity_type","entity_id","link_role")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "major" INTEGER NOT NULL,
    "minor" INTEGER NOT NULL,
    "status" "DocumentVersionStatus" NOT NULL DEFAULT 'draft',
    "content_format" "ContentFormat" NOT NULL,
    "content_ref" JSONB,
    "frozen_content" JSONB,
    "merge_snapshot" JSONB,
    "yjs_state" BYTEA,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "source_file_id" UUID,
    "hash_sha256" CHAR(64),
    "change_reason" TEXT,
    "change_summary" TEXT,
    "effective_at" TIMESTAMPTZ(6),
    "locked_at" TIMESTAMPTZ(6),
    "superseded_by_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_renditions" (
    "id" UUID NOT NULL,
    "document_version_id" UUID NOT NULL,
    "format" "RenditionFormat" NOT NULL,
    "language" "DocLanguage" NOT NULL,
    "file_id" UUID NOT NULL,
    "conformance" TEXT,
    "conformance_report" JSONB,
    "includes_signature_page" BOOLEAN NOT NULL DEFAULT false,
    "generator_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_renditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_comments" (
    "id" UUID NOT NULL,
    "document_version_id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "anchor_id" TEXT,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "document_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_type_policies" (
    "document_type" "DocumentType" NOT NULL,
    "required_steps" JSONB NOT NULL,
    "numbering_pattern" TEXT NOT NULL,
    "default_retention" TEXT NOT NULL,
    "periodic_review_months" INTEGER,

    CONSTRAINT "document_type_policies_pkey" PRIMARY KEY ("document_type")
);

-- CreateTable
CREATE TABLE "legal_holds" (
    "id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "scope" JSONB NOT NULL,
    "placed_by" UUID NOT NULL,
    "placed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_by" UUID,
    "released_at" TIMESTAMPTZ(6),

    CONSTRAINT "legal_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disposal_requests" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" "DisposalStatus" NOT NULL DEFAULT 'proposed',
    "document_ids" UUID[],
    "justification" TEXT NOT NULL,
    "requested_by" UUID NOT NULL,
    "executed_at" TIMESTAMPTZ(6),
    "certificate_document_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disposal_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signature_steps" (
    "id" UUID NOT NULL,
    "document_version_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "meaning" "SignatureMeaning" NOT NULL,
    "assignee_user_id" UUID,
    "assignee_role" TEXT,
    "status" "SignatureStepStatus" NOT NULL DEFAULT 'pending',
    "signature_id" UUID,
    "task_id" UUID,
    "decline_reason" TEXT,

    CONSTRAINT "signature_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signature_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target_kind" "SignatureTargetKind" NOT NULL,
    "target_id" UUID NOT NULL,
    "meaning" "SignatureMeaning" NOT NULL,
    "target_hash" CHAR(64) NOT NULL,
    "nonce_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "failures" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signature_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signed_snapshots" (
    "id" UUID NOT NULL,
    "entity_module" "ModuleCode" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "canonical_json" JSONB NOT NULL,
    "hash_sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signed_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signatures" (
    "id" UUID NOT NULL,
    "target_kind" "SignatureTargetKind" NOT NULL DEFAULT 'document_version',
    "document_version_id" UUID,
    "snapshot_id" UUID,
    "signer_user_id" UUID NOT NULL,
    "signer_printed_name" TEXT NOT NULL,
    "signer_title" TEXT,
    "meaning" "SignatureMeaning" NOT NULL,
    "meaning_statement_fr" TEXT NOT NULL,
    "meaning_statement_en" TEXT NOT NULL,
    "reason" TEXT,
    "signed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "auth_method" TEXT NOT NULL,
    "auth_time" TIMESTAMPTZ(6) NOT NULL,
    "signed_hash" CHAR(64) NOT NULL,
    "audit_event_id" UUID NOT NULL,
    "invalidated_at" TIMESTAMPTZ(6),
    "invalidation_reason" TEXT,

    CONSTRAINT "signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "seq" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_type" "ActorType" NOT NULL,
    "actor_id" UUID NOT NULL,
    "on_behalf_of_id" UUID,
    "action" TEXT NOT NULL,
    "module" "ModuleCode" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "changed_paths" TEXT[],
    "reason" TEXT,
    "approved_by" UUID,
    "correlation_id" TEXT NOT NULL,
    "session_id" TEXT,
    "prev_hash" CHAR(64) NOT NULL,
    "hash" CHAR(64) NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "number_sequences" (
    "prefix" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last_value" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("prefix","year")
);

-- CreateTable
CREATE TABLE "audit_anchors" (
    "id" UUID NOT NULL,
    "up_to_seq" BIGINT NOT NULL,
    "last_hash" CHAR(64) NOT NULL,
    "object_key" TEXT NOT NULL,
    "tsa_token" BYTEA,
    "anchored_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_anchors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deadlines" (
    "id" UUID NOT NULL,
    "rule_code" TEXT NOT NULL,
    "rule_version" INTEGER NOT NULL,
    "rule_snapshot" JSONB NOT NULL,
    "module" "ModuleCode" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "day0" DATE NOT NULL,
    "day0_at" TIMESTAMPTZ(6),
    "day0_evidence" JSONB,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "DeadlineStatus" NOT NULL DEFAULT 'open',
    "met_at" TIMESTAMPTZ(6),
    "met_evidence" JSONB,
    "late_by_minutes" INTEGER,
    "justification" TEXT,
    "escalation_level" INTEGER NOT NULL DEFAULT 0,
    "owner_user_id" UUID,
    "owner_role" TEXT,
    "parent_deadline_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "deadlines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deadline_reminders" (
    "id" UUID NOT NULL,
    "deadline_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "offset_label" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recipients" UUID[],

    CONSTRAINT "deadline_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holiday_calendar_days" (
    "id" UUID NOT NULL,
    "calendar" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "name_fr" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "approved_by" UUID,

    CONSTRAINT "holiday_calendar_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "module" "ModuleCode" NOT NULL,
    "title" TEXT NOT NULL,
    "title_key" TEXT,
    "title_params" JSONB,
    "assignee_id" UUID,
    "assignee_role" TEXT,
    "due_at" TIMESTAMPTZ(6),
    "deadline_id" UUID,
    "entity_module" "ModuleCode" NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'open',
    "priority" "TaskPriority" NOT NULL DEFAULT 'normal',
    "outcome" TEXT,
    "blocked_reason" TEXT,
    "created_by" UUID NOT NULL,
    "completed_by" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "template_code" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "entity_module" "ModuleCode",
    "entity_type" TEXT,
    "entity_id" UUID,
    "status" "NotificationStatus" NOT NULL DEFAULT 'queued',
    "sent_at" TIMESTAMPTZ(6),
    "read_at" TIMESTAMPTZ(6),
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "template_code" TEXT NOT NULL,
    "email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "digest" TEXT NOT NULL DEFAULT 'immediate',

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id","template_code")
);

-- CreateTable
CREATE TABLE "search_entries" (
    "id" UUID NOT NULL,
    "source_module" "ModuleCode" NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "language" "DocLanguage" NOT NULL,
    -- [SQL brut M0-04] colonnes générées (Prisma : Unsupported("tsvector"), lecture seule)
    "tsv_fr" tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('biovigil_fr'::regconfig, coalesce("title", '')), 'A')
        || setweight(to_tsvector('biovigil_fr'::regconfig, coalesce("body", '')), 'B')
    ) STORED,
    "tsv_en" tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('biovigil_en'::regconfig, coalesce("title", '')), 'A')
        || setweight(to_tsvector('biovigil_en'::regconfig, coalesce("body", '')), 'B')
    ) STORED,
    "product_ids" UUID[],
    "dins" TEXT[],
    "doc_type" TEXT,
    "status" TEXT,
    "confidentiality" "Confidentiality" NOT NULL,
    "required_permission" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6),
    "url_path" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "search_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_searches" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "query" JSONB NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_records" (
    "id" UUID NOT NULL,
    "source" "SearchRecordSource" NOT NULL,
    "source_module" "ModuleCode" NOT NULL,
    "detail_ref" JSONB,
    "query" TEXT NOT NULL,
    "run_at" TIMESTAMPTZ(6) NOT NULL,
    "results_count" INTEGER NOT NULL,
    "reviewer_id" UUID,
    "evidence_document_id" UUID,

    CONSTRAINT "search_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "source_description" TEXT NOT NULL,
    "procedure_document_id" UUID,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'draft',
    "counts" JSONB NOT NULL DEFAULT '{}',
    "transfer_record_document_id" UUID,
    "started_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_items" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "parent_item_id" UUID,
    "original_filename" TEXT NOT NULL,
    "original_path" TEXT,
    "original_modified_at" TIMESTAMPTZ(6),
    "file_id" UUID NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "mime" TEXT NOT NULL,
    "status" "ImportItemStatus" NOT NULL DEFAULT 'received',
    "text_file_id" UUID,
    "ocr_applied" BOOLEAN NOT NULL DEFAULT false,
    "ocr_confidence" DOUBLE PRECISION,
    "detected_language" "DocLanguage",
    "pii_suspected" BOOLEAN NOT NULL DEFAULT false,
    "duplicate_of_item_id" UUID,
    "suggestions" JSONB,
    "confirmed_document_id" UUID,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "errors" JSONB,

    CONSTRAINT "import_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "value" JSONB,
    "prudent_default" JSONB NOT NULL,
    "description_key" TEXT NOT NULL,
    "owner_module" "ModuleCode" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "config_change_requests" (
    "id" UUID NOT NULL,
    "target_kind" TEXT NOT NULL,
    "target_key" TEXT NOT NULL,
    "proposed" JSONB NOT NULL,
    "current" JSONB,
    "reason" TEXT NOT NULL,
    "status" "ConfigChangeStatus" NOT NULL DEFAULT 'proposed',
    "proposed_by" UUID NOT NULL,
    "approved_by" UUID,
    "applied_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "config_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_transfer_authorizations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "destination_country" CHAR(2) NOT NULL,
    "destination_province" VARCHAR(3),
    "purpose" TEXT NOT NULL,
    "efvp_document_id" UUID NOT NULL,
    "agreement_document_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "approved_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_transfer_authorizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_requests" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "requesting_module" "ModuleCode" NOT NULL,
    "impacted_modules" "ModuleCode"[],
    "file_path" TEXT NOT NULL,
    "status" "ContractRequestStatus" NOT NULL DEFAULT 'proposed',
    "decision" TEXT,
    "released_version" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "contract_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_outbox" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "schema_version" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "actor_id" UUID,
    "correlation_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "event_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_events" (
    "consumer" TEXT NOT NULL,
    "event_id" UUID NOT NULL,
    "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_events_pkey" PRIMARY KEY ("consumer","event_id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "authority" "SubmissionAuthority" NOT NULL,
    "channel" "SubmissionChannel" NOT NULL,
    "payload_document_version_ids" UUID[],
    "dossier_id" TEXT,
    "sequence" TEXT,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'draft',
    "source_module" "ModuleCode" NOT NULL,
    "source_ref" JSONB NOT NULL,
    "deadline_id" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "ack_received_at" TIMESTAMPTZ(6),
    "hc_official_receipt_at" TIMESTAMPTZ(6),
    "deemed_receipt_date" DATE,
    "ack_payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_neq_key" ON "organizations"("neq");

-- CreateIndex
CREATE UNIQUE INDEX "partners_organization_id_partner_type_key" ON "partners"("organization_id", "partner_type");

-- CreateIndex
CREATE UNIQUE INDEX "substances_inn_fr_key" ON "substances"("inn_fr");

-- CreateIndex
CREATE UNIQUE INDEX "products_brand_name_key" ON "products"("brand_name");

-- CreateIndex
CREATE UNIQUE INDEX "product_presentations_din_key" ON "product_presentations"("din");

-- CreateIndex
CREATE UNIQUE INDEX "product_presentations_product_id_strength_key" ON "product_presentations"("product_id", "strength");

-- CreateIndex
CREATE INDEX "regulatory_authorizations_type_status_idx" ON "regulatory_authorizations"("type", "status");

-- CreateIndex
CREATE INDEX "regulatory_authorizations_expires_at_idx" ON "regulatory_authorizations"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "persons_user_id_key" ON "persons"("user_id");

-- CreateIndex
CREATE INDEX "person_regulatory_roles_role_valid_to_idx" ON "person_regulatory_roles"("role", "valid_to");

-- CreateIndex
CREATE UNIQUE INDEX "users_oidc_issuer_oidc_subject_key" ON "users"("oidc_issuer", "oidc_subject");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "user_role_assignments_user_id_revoked_at_idx" ON "user_role_assignments"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "auth_events_user_id_at_idx" ON "auth_events"("user_id", "at");

-- CreateIndex
CREATE INDEX "file_objects_sha256_idx" ON "file_objects"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "file_objects_bucket_object_key_object_version_id_key" ON "file_objects"("bucket", "object_key", "object_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "encryption_keys_scope_module_scope_type_scope_id_key" ON "encryption_keys"("scope_module", "scope_type", "scope_id");

-- CreateIndex
CREATE INDEX "attachments_owner_module_owner_type_owner_id_idx" ON "attachments"("owner_module", "owner_type", "owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "classification_nodes_code_key" ON "classification_nodes"("code");

-- CreateIndex
CREATE UNIQUE INDEX "documents_number_key" ON "documents"("number");

-- CreateIndex
CREATE UNIQUE INDEX "documents_current_version_id_key" ON "documents"("current_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_effective_version_id_key" ON "documents"("effective_version_id");

-- CreateIndex
CREATE INDEX "documents_module_type_idx" ON "documents"("module", "type");

-- CreateIndex
CREATE INDEX "documents_retention_until_legal_hold_lifecycle_idx" ON "documents"("retention_until", "legal_hold", "lifecycle");

-- CreateIndex
CREATE INDEX "document_links_entity_module_entity_type_entity_id_idx" ON "document_links"("entity_module", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "document_versions_status_idx" ON "document_versions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_major_minor_key" ON "document_versions"("document_id", "major", "minor");

-- CreateIndex
CREATE INDEX "document_renditions_document_version_id_format_idx" ON "document_renditions"("document_version_id", "format");

-- CreateIndex
CREATE INDEX "document_comments_document_version_id_thread_id_idx" ON "document_comments"("document_version_id", "thread_id");

-- CreateIndex
CREATE UNIQUE INDEX "disposal_requests_number_key" ON "disposal_requests"("number");

-- CreateIndex
CREATE UNIQUE INDEX "signature_steps_signature_id_key" ON "signature_steps"("signature_id");

-- CreateIndex
CREATE UNIQUE INDEX "signature_steps_document_version_id_order_key" ON "signature_steps"("document_version_id", "order");

-- CreateIndex
CREATE INDEX "signatures_document_version_id_idx" ON "signatures"("document_version_id");

-- CreateIndex
CREATE INDEX "signatures_signer_user_id_signed_at_idx" ON "signatures"("signer_user_id", "signed_at");

-- CreateIndex
CREATE UNIQUE INDEX "audit_events_seq_key" ON "audit_events"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "audit_events_hash_key" ON "audit_events"("hash");

-- CreateIndex
CREATE INDEX "audit_events_entity_type_entity_id_seq_idx" ON "audit_events"("entity_type", "entity_id", "seq");

-- CreateIndex
CREATE INDEX "audit_events_actor_id_at_idx" ON "audit_events"("actor_id", "at");

-- CreateIndex
CREATE INDEX "audit_events_module_at_idx" ON "audit_events"("module", "at");

-- CreateIndex
CREATE INDEX "deadlines_status_due_at_idx" ON "deadlines"("status", "due_at");

-- CreateIndex
CREATE INDEX "deadlines_module_entity_type_entity_id_idx" ON "deadlines"("module", "entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "holiday_calendar_days_calendar_date_key" ON "holiday_calendar_days"("calendar", "date");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_number_key" ON "tasks"("number");

-- CreateIndex
CREATE INDEX "tasks_assignee_id_status_due_at_idx" ON "tasks"("assignee_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "tasks_assignee_role_status_due_at_idx" ON "tasks"("assignee_role", "status", "due_at");

-- CreateIndex
CREATE INDEX "notifications_recipient_id_status_created_at_idx" ON "notifications"("recipient_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "search_entries_tsv_fr_idx" ON "search_entries" USING GIN ("tsv_fr");

-- CreateIndex
CREATE INDEX "search_entries_tsv_en_idx" ON "search_entries" USING GIN ("tsv_en");

-- CreateIndex
CREATE INDEX "search_entries_title_trgm_idx" ON "search_entries" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "search_entries_dins_idx" ON "search_entries" USING GIN ("dins");

-- CreateIndex
CREATE UNIQUE INDEX "search_entries_source_module_source_type_source_id_key" ON "search_entries"("source_module", "source_type", "source_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_batches_number_key" ON "import_batches"("number");

-- CreateIndex
CREATE INDEX "import_items_batch_id_status_idx" ON "import_items"("batch_id", "status");

-- CreateIndex
CREATE INDEX "import_items_sha256_idx" ON "import_items"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "contract_requests_slug_key" ON "contract_requests"("slug");

-- CreateIndex
CREATE INDEX "event_outbox_published_at_occurred_at_idx" ON "event_outbox"("published_at", "occurred_at");

-- AddForeignKey
ALTER TABLE "partners" ADD CONSTRAINT "partners_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_agreements" ADD CONSTRAINT "partner_agreements_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_agreements" ADD CONSTRAINT "partner_agreements_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_licensor_partner_id_fkey" FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_substances" ADD CONSTRAINT "product_substances_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_substances" ADD CONSTRAINT "product_substances_substance_id_fkey" FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_presentations" ADD CONSTRAINT "product_presentations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulatory_authorizations" ADD CONSTRAINT "regulatory_authorizations_holder_organization_id_fkey" FOREIGN KEY ("holder_organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regulatory_authorizations" ADD CONSTRAINT "regulatory_authorizations_product_presentation_id_fkey" FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "persons" ADD CONSTRAINT "persons_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "persons" ADD CONSTRAINT "persons_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_regulatory_roles" ADD CONSTRAINT "person_regulatory_roles_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_role_code_fkey" FOREIGN KEY ("role_code") REFERENCES "roles"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classification_nodes" ADD CONSTRAINT "classification_nodes_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "classification_nodes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_classification_node_id_fkey" FOREIGN KEY ("classification_node_id") REFERENCES "classification_nodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_renditions" ADD CONSTRAINT "document_renditions_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_renditions" ADD CONSTRAINT "document_renditions_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_comments" ADD CONSTRAINT "document_comments_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_steps" ADD CONSTRAINT "signature_steps_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadline_reminders" ADD CONSTRAINT "deadline_reminders_deadline_id_fkey" FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_items" ADD CONSTRAINT "import_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_transfer_authorizations" ADD CONSTRAINT "data_transfer_authorizations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Partie 2 — SQL brut du lot M0-04 (M0 §5.1, §5.2, §12.2 ; CLAUDE.md §2)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 2.1 Contraintes CHECK (non modélisables par Prisma ; ignorées par `prisma migrate diff`)
-- ---------------------------------------------------------------------------

-- DIN : 8 chiffres exactement (M0 §5.2, ProductPresentation.din). CHAR(8) complète par des espaces :
-- une valeur de 7 chiffres devient « 1234567 » + espace et échoue donc au contrôle.
ALTER TABLE "product_presentations"
    ADD CONSTRAINT "product_presentations_din_format_chk" CHECK ("din" IS NULL OR "din" ~ '^[0-9]{8}$');

-- Calendriers de jours fériés autorisés (02 : CA_FED, QC, ON ; INT-09).
ALTER TABLE "holiday_calendar_days"
    ADD CONSTRAINT "holiday_calendar_days_calendar_chk" CHECK ("calendar" IN ('CA_FED', 'QC', 'ON'));

-- Chaîne d'audit : hachages SHA-256 en hexadécimal minuscule (M0 §7.1.4).
ALTER TABLE "audit_events"
    ADD CONSTRAINT "audit_events_hash_format_chk" CHECK ("hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "audit_events_prev_hash_format_chk" CHECK ("prev_hash" ~ '^[0-9a-f]{64}$');

-- Signatures : cible cohérente avec son type, preuve d'identité par jeton OIDC frais (DC-M0-ESIGN).
ALTER TABLE "signatures"
    ADD CONSTRAINT "signatures_target_chk" CHECK (
        ("target_kind" = 'document_version' AND "document_version_id" IS NOT NULL AND "snapshot_id" IS NULL)
        OR ("target_kind" = 'entity_snapshot' AND "snapshot_id" IS NOT NULL AND "document_version_id" IS NULL)
    ),
    ADD CONSTRAINT "signatures_auth_method_chk" CHECK ("auth_method" = 'oidc_reauth_mfa'),
    ADD CONSTRAINT "signatures_signed_hash_format_chk" CHECK ("signed_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "signatures_invalidation_chk" CHECK (("invalidated_at" IS NULL) = ("invalidation_reason" IS NULL));

-- Compteurs de numérotation lisible.
ALTER TABLE "number_sequences"
    ADD CONSTRAINT "number_sequences_prefix_chk" CHECK ("prefix" ~ '^[A-Z]{2,10}$'),
    ADD CONSTRAINT "number_sequences_year_chk" CHECK ("year" BETWEEN 2000 AND 2999),
    ADD CONSTRAINT "number_sequences_last_value_chk" CHECK ("last_value" >= 0);

-- ---------------------------------------------------------------------------
-- 2.2 Tables en ajout seulement (M0 §5.1) : déclencheurs BEFORE UPDATE OR DELETE et BEFORE TRUNCATE
--     Le déclencheur s'applique à tous les rôles, y compris le propriétaire du schéma.
-- ---------------------------------------------------------------------------
CREATE FUNCTION "biovigil_forbid_modification"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: % refusé sur la table % (ajout seulement)', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'P0001', HINT = 'M0 §5.1 : corriger par un nouvel enregistrement, jamais par UPDATE/DELETE.';
END;
$$;

CREATE TRIGGER "audit_events_append_only" BEFORE UPDATE OR DELETE ON "audit_events"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "audit_events_no_truncate" BEFORE TRUNCATE ON "audit_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

CREATE TRIGGER "auth_events_append_only" BEFORE UPDATE OR DELETE ON "auth_events"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "auth_events_no_truncate" BEFORE TRUNCATE ON "auth_events"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

CREATE TRIGGER "deadline_reminders_append_only" BEFORE UPDATE OR DELETE ON "deadline_reminders"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "deadline_reminders_no_truncate" BEFORE TRUNCATE ON "deadline_reminders"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

CREATE TRIGGER "signatures_no_truncate" BEFORE TRUNCATE ON "signatures"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "event_outbox_no_truncate" BEFORE TRUNCATE ON "event_outbox"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

-- Signatures : ajout seulement, sauf l'invalidation unique (invalidated_at + invalidation_reason)
-- d'une signature dont la version de document n'est pas encore signée (M0 §5.2 : « seulement avant
-- l'état signed (rejet) »). Toute autre colonne est figée ; aucune suppression.
CREATE FUNCTION "biovigil_signatures_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_status text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: DELETE refusé sur la table signatures (ajout seulement)'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD."invalidated_at" IS NOT NULL THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: signature déjà invalidée' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."invalidated_at" IS NULL OR NEW."invalidation_reason" IS NULL
       OR (to_jsonb(NEW) - 'invalidated_at' - 'invalidation_reason')
          IS DISTINCT FROM (to_jsonb(OLD) - 'invalidated_at' - 'invalidation_reason') THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: seule l''invalidation (invalidated_at, invalidation_reason) est permise sur signatures'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD."target_kind" <> 'document_version' THEN
        -- Valeur prudente : la spec ne définit l'invalidation que pour une version de document.
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: invalidation d''une signature d''instantané non permise'
            USING ERRCODE = 'P0001';
    END IF;
    SELECT "status"::text INTO v_status FROM "document_versions" WHERE "id" = OLD."document_version_id";
    IF v_status IS NULL OR v_status NOT IN ('draft', 'in_review', 'approved') THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: invalidation refusée, la version est à l''état %', coalesce(v_status, 'inconnu')
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "signatures_append_only" BEFORE UPDATE OR DELETE ON "signatures"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_signatures_guard"();

-- Outbox : un événement publié est immuable ; avant publication, seuls published_at et attempts
-- évoluent ; aucune suppression (perte d'un événement).
CREATE FUNCTION "biovigil_event_outbox_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: DELETE refusé sur la table event_outbox' USING ERRCODE = 'P0001';
    END IF;
    IF OLD."published_at" IS NOT NULL THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: événement déjà publié, modification refusée' USING ERRCODE = 'P0001';
    END IF;
    IF (to_jsonb(NEW) - 'published_at' - 'attempts') IS DISTINCT FROM (to_jsonb(OLD) - 'published_at' - 'attempts') THEN
        RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: seuls published_at et attempts évoluent sur event_outbox'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "event_outbox_append_only" BEFORE UPDATE OR DELETE ON "event_outbox"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_event_outbox_guard"();

-- ---------------------------------------------------------------------------
-- 2.3 Garde de la chaîne d'audit (M0 §7.1.4)
--     Le hachage est calculé par @biovigil/audit (JCS, RFC 8785) sous pg_advisory_xact_lock(2026112804).
--     La base vérifie le chaînage : seq strictement croissant et prev_hash = hash du dernier événement
--     (64 zéros pour le premier). Elle ne recalcule pas le SHA-256 (tâche audit-chain-verify).
-- ---------------------------------------------------------------------------
CREATE FUNCTION "biovigil_audit_chain_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_last_seq  bigint;
    v_last_hash text;
BEGIN
    PERFORM pg_advisory_xact_lock(2026112804);
    SELECT "seq", "hash" INTO v_last_seq, v_last_hash FROM "audit_events" ORDER BY "seq" DESC LIMIT 1;
    IF v_last_seq IS NULL THEN
        IF NEW."prev_hash" <> repeat('0', 64) THEN
            RAISE EXCEPTION 'BIOVIGIL_AUDIT_CHAIN: le premier événement doit avoir prev_hash = 64 zéros'
                USING ERRCODE = 'P0001';
        END IF;
    ELSE
        IF NEW."seq" <= v_last_seq THEN
            RAISE EXCEPTION 'BIOVIGIL_AUDIT_CHAIN: seq % non croissant (dernier : %)', NEW."seq", v_last_seq
                USING ERRCODE = 'P0001';
        END IF;
        IF NEW."prev_hash" <> v_last_hash THEN
            RAISE EXCEPTION 'BIOVIGIL_AUDIT_CHAIN: prev_hash ne correspond pas au dernier événement (seq %)', v_last_seq
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "audit_events_chain_guard" BEFORE INSERT ON "audit_events"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_audit_chain_guard"();

-- ---------------------------------------------------------------------------
-- 2.4 Numérotation métier lisible (M0 §5.2 : biovigil_number(prefix, year))
--     BIO-<PRÉFIXE>-<AAAA>-<N…> ; compteur par (préfixe, année) dans number_sequences.
--     Transactionnel : un ROLLBACK rend le numéro (pas de trou, contrairement à une SEQUENCE).
--     Année par défaut : année civile courante à l'heure de l'Est (America/Toronto).
-- ---------------------------------------------------------------------------
CREATE FUNCTION "biovigil_number"(p_prefix text, p_year integer DEFAULT NULL, p_width integer DEFAULT 6)
    RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path FROM CURRENT AS $$
DECLARE
    v_year  integer := coalesce(p_year, extract(year FROM (now() AT TIME ZONE 'America/Toronto'))::integer);
    v_value bigint;
BEGIN
    IF p_prefix IS NULL OR p_prefix !~ '^[A-Z]{2,10}$' THEN
        RAISE EXCEPTION 'BIOVIGIL_NUMBERING: préfixe invalide' USING ERRCODE = '22023';
    END IF;
    IF p_width IS NULL OR p_width < 4 OR p_width > 9 THEN
        RAISE EXCEPTION 'BIOVIGIL_NUMBERING: largeur invalide (4 à 9)' USING ERRCODE = '22023';
    END IF;
    INSERT INTO "number_sequences" ("prefix", "year", "last_value", "updated_at")
    VALUES (p_prefix, v_year, 1, now())
    ON CONFLICT ("prefix", "year")
        DO UPDATE SET "last_value" = "number_sequences"."last_value" + 1, "updated_at" = now()
    RETURNING "last_value" INTO v_value;
    IF length(v_value::text) > p_width THEN
        RAISE EXCEPTION 'BIOVIGIL_NUMBERING: capacité dépassée pour %-%', p_prefix, v_year USING ERRCODE = '22003';
    END IF;
    RETURN format('BIO-%s-%s-%s', p_prefix, v_year, lpad(v_value::text, p_width, '0'));
END;
$$;

-- ---------------------------------------------------------------------------
-- 2.5 Rôle applicatif biovigil_app (distinct du propriétaire du schéma, M0 §5.2) et REVOKE
--     Le rôle est NOLOGIN ici ; l'infrastructure crée l'utilisateur de connexion membre de ce rôle.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'biovigil_app') THEN
        CREATE ROLE biovigil_app NOLOGIN;
    END IF;
END;
$$;

DO $$
DECLARE
    s text := quote_ident(current_schema());
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %s TO biovigil_app', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %s TO biovigil_app', s);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %s TO biovigil_app', s);
    -- Tables créées plus tard par le même propriétaire (migrations des modules) : mêmes droits par défaut.
    -- Une table de module en ajout seulement doit faire son propre REVOKE dans sa migration.
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %s GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO biovigil_app', s);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %s GRANT USAGE, SELECT ON SEQUENCES TO biovigil_app', s);
    -- Historique des migrations : aucun accès pour l'application.
    IF to_regclass(s || '._prisma_migrations') IS NOT NULL THEN
        EXECUTE format('REVOKE ALL ON %s._prisma_migrations FROM biovigil_app', s);
    END IF;
END;
$$;

REVOKE UPDATE, DELETE, TRUNCATE ON "audit_events", "auth_events", "deadline_reminders" FROM biovigil_app;
REVOKE UPDATE, DELETE, TRUNCATE ON "signatures" FROM biovigil_app;
GRANT UPDATE ("invalidated_at", "invalidation_reason") ON "signatures" TO biovigil_app;
REVOKE DELETE, TRUNCATE ON "event_outbox" FROM biovigil_app;
-- Compteurs : modifiés seulement par biovigil_number() (SECURITY DEFINER, propriétaire du schéma).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "number_sequences" FROM biovigil_app;
REVOKE ALL ON FUNCTION "biovigil_number"(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "biovigil_number"(text, integer, integer) TO biovigil_app;
