-- Migration du lot M7-01 (propriété M7) : validation du système (inventaire, risques, REQ, URS,
-- tests, versions, matrice, changements, revues techniques, qualification des connecteurs M6).
-- Partie 1 générée par `prisma migrate diff` (instructions M7 seulement) ; partie 2 en SQL brut :
-- clés étrangères vers core, contrôles, ajout seulement, aucune suppression physique.

-- CreateEnum
CREATE TYPE "M7RiskClass" AS ENUM ('high', 'medium', 'low');

-- CreateEnum
CREATE TYPE "M7GampCategory" AS ENUM ('cat1', 'cat3', 'cat4', 'cat5');

-- CreateEnum
CREATE TYPE "M7TestType" AS ENUM ('iq', 'oq', 'pq', 'unit', 'e2e', 'acceptance', 'manual');

-- CreateEnum
CREATE TYPE "M7TestResult" AS ENUM ('pass', 'fail', 'blocked', 'not_run');

-- CreateEnum
CREATE TYPE "M7ReqStatus" AS ENUM ('confirmed', 'to_confirm', 'withdrawn');

-- CreateTable
CREATE TABLE "m7_system_inventory_item" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "supplier_id" UUID,
    "gamp_category" "M7GampCategory" NOT NULL,
    "gxp_impact" BOOLEAN NOT NULL,
    "personal_info" BOOLEAN NOT NULL,
    "hosting_region" TEXT,
    "description_doc_id" UUID,
    "owner_process_id" UUID NOT NULL,
    "owner_system_id" UUID NOT NULL,
    "validation_status" TEXT NOT NULL DEFAULT 'not_validated',
    "last_periodic_review_at" TIMESTAMPTZ(6),
    "next_periodic_review_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_system_inventory_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_risk_assessment" (
    "id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "function_ref" TEXT NOT NULL,
    "hazard" TEXT NOT NULL,
    "severity" INTEGER NOT NULL,
    "probability" INTEGER NOT NULL,
    "detectability" INTEGER NOT NULL,
    "risk_class" "M7RiskClass" NOT NULL,
    "controls" TEXT NOT NULL,
    "req_codes" TEXT[],
    "document_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_risk_assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_requirement" (
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "timing" TEXT,
    "source_url" TEXT NOT NULL,
    "status" "M7ReqStatus" NOT NULL,
    "spec_path" TEXT NOT NULL,
    "spec_git_blob" TEXT NOT NULL,
    "risk_class" "M7RiskClass",
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "last_changed_at" TIMESTAMPTZ(6) NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(6),

    CONSTRAINT "m7_requirement_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "m7_user_requirement" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "req_codes" TEXT[],
    "risk_class" "M7RiskClass" NOT NULL,
    "approved_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_user_requirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_test_case" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "type" "M7TestType" NOT NULL,
    "file_path" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "req_codes" TEXT[],
    "manual_script_version_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_test_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_test_execution" (
    "id" UUID NOT NULL,
    "test_case_id" UUID NOT NULL,
    "release_id" UUID NOT NULL,
    "environment" TEXT NOT NULL,
    "result" "M7TestResult" NOT NULL,
    "executed_at" TIMESTAMPTZ(6) NOT NULL,
    "executed_by_id" UUID,
    "ci_run_url" TEXT,
    "commit_sha" TEXT NOT NULL,
    "evidence_refs" TEXT[],
    "reviewed_by_id" UUID,
    "deviation_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_test_execution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_release" (
    "id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "commit_sha" TEXT NOT NULL,
    "image_digests" JSONB NOT NULL,
    "validation_plan_version_id" UUID,
    "vsr_version_id" UUID,
    "vsr_signature_id" UUID,
    "vsr_approved_at" TIMESTAMPTZ(6),
    "matrix_snapshot_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'candidate',
    "deployed_validation_at" TIMESTAMPTZ(6),
    "released_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_release_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_traceability_snapshot" (
    "id" UUID NOT NULL,
    "release_id" UUID NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL,
    "json_ref" TEXT NOT NULL,
    "csv_ref" TEXT NOT NULL,
    "document_version_id" UUID,
    "sha256" TEXT NOT NULL,
    "stats" JSONB NOT NULL,

    CONSTRAINT "m7_traceability_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_connector_qualification" (
    "id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "oq_execution_ids" UUID[],
    "signature_id" UUID NOT NULL,
    "qualified_by_id" UUID NOT NULL,
    "qualified_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_connector_qualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_change_request" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "gxp_impact" BOOLEAN NOT NULL,
    "impacted_req_codes" TEXT[],
    "revalidation_scope" TEXT,
    "privacy_impact" BOOLEAN NOT NULL DEFAULT false,
    "linked_pr_urls" TEXT[],
    "target_release_id" UUID,
    "requested_by_id" UUID NOT NULL,
    "approved_signature_ids" UUID[],
    "implemented_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_change_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_periodic_review" (
    "id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "inputs" JSONB NOT NULL,
    "conclusion" TEXT NOT NULL,
    "document_version_id" UUID,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_periodic_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_audit_trail_review" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "sample_query" JSONB NOT NULL,
    "sample_size" INTEGER NOT NULL,
    "hash_chain_ok" BOOLEAN NOT NULL,
    "findings" TEXT,
    "reviewer_id" UUID NOT NULL,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL,
    "deviation_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_audit_trail_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_access_review" (
    "id" UUID NOT NULL,
    "period_to" DATE NOT NULL,
    "users_checked" INTEGER NOT NULL,
    "removals" INTEGER NOT NULL,
    "findings" TEXT,
    "reviewer_id" UUID NOT NULL,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_access_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_backup_restore_test" (
    "id" UUID NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "backup_date" TIMESTAMPTZ(6) NOT NULL,
    "scope" TEXT NOT NULL,
    "rto_minutes" INTEGER NOT NULL,
    "rpo_minutes" INTEGER NOT NULL,
    "integrity_ok" BOOLEAN NOT NULL,
    "evidence_refs" TEXT[],
    "performed_by_id" UUID NOT NULL,
    "reviewed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_backup_restore_test_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "m7_risk_assessment_system_id_idx" ON "m7_risk_assessment"("system_id");

-- CreateIndex
CREATE INDEX "m7_requirement_module_status_idx" ON "m7_requirement"("module", "status");

-- CreateIndex
CREATE UNIQUE INDEX "m7_user_requirement_code_key" ON "m7_user_requirement"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m7_test_case_key_key" ON "m7_test_case"("key");

-- CreateIndex
CREATE INDEX "m7_test_execution_release_id_result_idx" ON "m7_test_execution"("release_id", "result");

-- CreateIndex
CREATE UNIQUE INDEX "m7_release_version_key" ON "m7_release"("version");

-- CreateIndex
CREATE INDEX "m7_traceability_snapshot_release_id_idx" ON "m7_traceability_snapshot"("release_id");

-- CreateIndex
CREATE INDEX "m7_connector_qualification_channel_authority_environment_idx" ON "m7_connector_qualification"("channel", "authority", "environment");

-- CreateIndex
CREATE UNIQUE INDEX "m7_change_request_number_key" ON "m7_change_request"("number");

-- CreateIndex
CREATE INDEX "m7_change_request_status_idx" ON "m7_change_request"("status");

-- CreateIndex
CREATE INDEX "m7_periodic_review_system_id_idx" ON "m7_periodic_review"("system_id");

-- AddForeignKey
ALTER TABLE "m7_risk_assessment" ADD CONSTRAINT "m7_risk_assessment_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "m7_system_inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_test_case_id_fkey" FOREIGN KEY ("test_case_id") REFERENCES "m7_test_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "m7_release"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m7_traceability_snapshot" ADD CONSTRAINT "m7_traceability_snapshot_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "m7_release"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (suffixe _xfk : absentes du schéma Prisma)
ALTER TABLE "m7_system_inventory_item" ADD CONSTRAINT "m7_system_inventory_item_supplier_id_xfk"
    FOREIGN KEY ("supplier_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_system_inventory_item" ADD CONSTRAINT "m7_system_inventory_item_description_doc_id_xfk"
    FOREIGN KEY ("description_doc_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_system_inventory_item" ADD CONSTRAINT "m7_system_inventory_item_owner_process_id_xfk"
    FOREIGN KEY ("owner_process_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_system_inventory_item" ADD CONSTRAINT "m7_system_inventory_item_owner_system_id_xfk"
    FOREIGN KEY ("owner_system_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_risk_assessment" ADD CONSTRAINT "m7_risk_assessment_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_user_requirement" ADD CONSTRAINT "m7_user_requirement_approved_version_id_xfk"
    FOREIGN KEY ("approved_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_test_case" ADD CONSTRAINT "m7_test_case_manual_script_version_id_xfk"
    FOREIGN KEY ("manual_script_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_executed_by_id_xfk"
    FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_reviewed_by_id_xfk"
    FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_validation_plan_version_id_xfk"
    FOREIGN KEY ("validation_plan_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_vsr_version_id_xfk"
    FOREIGN KEY ("vsr_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_vsr_signature_id_xfk"
    FOREIGN KEY ("vsr_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_matrix_snapshot_id_xfk"
    FOREIGN KEY ("matrix_snapshot_id") REFERENCES "m7_traceability_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_traceability_snapshot" ADD CONSTRAINT "m7_traceability_snapshot_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_connector_qualification" ADD CONSTRAINT "m7_connector_qualification_signature_id_xfk"
    FOREIGN KEY ("signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_connector_qualification" ADD CONSTRAINT "m7_connector_qualification_qualified_by_id_xfk"
    FOREIGN KEY ("qualified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_change_request" ADD CONSTRAINT "m7_change_request_target_release_id_xfk"
    FOREIGN KEY ("target_release_id") REFERENCES "m7_release"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_change_request" ADD CONSTRAINT "m7_change_request_requested_by_id_xfk"
    FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_periodic_review" ADD CONSTRAINT "m7_periodic_review_system_id_xfk"
    FOREIGN KEY ("system_id") REFERENCES "m7_system_inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_periodic_review" ADD CONSTRAINT "m7_periodic_review_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_audit_trail_review" ADD CONSTRAINT "m7_audit_trail_review_reviewer_id_xfk"
    FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_access_review" ADD CONSTRAINT "m7_access_review_reviewer_id_xfk"
    FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_backup_restore_test" ADD CONSTRAINT "m7_backup_restore_test_performed_by_id_xfk"
    FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_backup_restore_test" ADD CONSTRAINT "m7_backup_restore_test_reviewed_by_id_xfk"
    FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "m7_system_inventory_item" ADD CONSTRAINT "m7_system_inventory_item_status_chk"
    CHECK ("validation_status" IN ('not_validated', 'validated', 'revalidation_required', 'retired'));
ALTER TABLE "m7_risk_assessment" ADD CONSTRAINT "m7_risk_assessment_scores_chk"
    CHECK ("severity" BETWEEN 1 AND 5 AND "probability" BETWEEN 1 AND 5 AND "detectability" BETWEEN 1 AND 5);
ALTER TABLE "m7_requirement" ADD CONSTRAINT "m7_requirement_code_chk"
    CHECK ("code" ~ '^REQ-M[0-8]-[0-9]{3}$' AND "module" ~ '^m[0-8]$');
ALTER TABLE "m7_requirement" ADD CONSTRAINT "m7_requirement_withdrawn_chk"
    CHECK (("status" = 'withdrawn') = ("withdrawn_at" IS NOT NULL));
ALTER TABLE "m7_user_requirement" ADD CONSTRAINT "m7_user_requirement_code_chk"
    CHECK ("code" ~ '^URS-[0-9]{3}$');
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_environment_chk"
    CHECK ("environment" IN ('ci', 'validation', 'production'));
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_review_chk"
    CHECK ("reviewed_by_id" IS NULL OR "executed_by_id" IS NULL OR "reviewed_by_id" <> "executed_by_id");
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_status_chk"
    CHECK ("status" IN ('candidate', 'validated', 'released', 'rejected', 'rolled_back'));
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_version_chk"
    CHECK ("version" ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$');
-- Barrière M7_RELEASE_GATE : une version n'est validée ou publiée qu'avec un VSR approuvé.
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_vsr_chk"
    CHECK ("status" NOT IN ('validated', 'released')
        OR ("vsr_version_id" IS NOT NULL AND "vsr_signature_id" IS NOT NULL AND "vsr_approved_at" IS NOT NULL));
ALTER TABLE "m7_release" ADD CONSTRAINT "m7_release_released_chk"
    CHECK ("status" <> 'released' OR "released_at" IS NOT NULL);
ALTER TABLE "m7_traceability_snapshot" ADD CONSTRAINT "m7_traceability_snapshot_sha_chk"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m7_connector_qualification" ADD CONSTRAINT "m7_connector_qualification_chk"
    CHECK ("environment" IN ('ci', 'validation', 'production') AND cardinality("oq_execution_ids") >= 1);
ALTER TABLE "m7_change_request" ADD CONSTRAINT "m7_change_request_number_chk"
    CHECK ("number" ~ '^BIO-CR-[0-9]{4}-[0-9]{3,6}$');
ALTER TABLE "m7_change_request" ADD CONSTRAINT "m7_change_request_category_chk"
    CHECK ("category" IN ('minor', 'major', 'emergency', 'configuration', 'infrastructure'));
ALTER TABLE "m7_change_request" ADD CONSTRAINT "m7_change_request_status_chk"
    CHECK ("status" IN ('draft', 'impact_assessment', 'pending_approval', 'approved', 'rejected',
        'verified', 'implemented', 'closed', 'emergency_implemented'));
ALTER TABLE "m7_periodic_review" ADD CONSTRAINT "m7_periodic_review_chk"
    CHECK ("conclusion" IN ('remains_validated', 'actions_required', 'revalidation_required')
        AND "period_to" >= "period_from");
ALTER TABLE "m7_audit_trail_review" ADD CONSTRAINT "m7_audit_trail_review_chk"
    CHECK ("method" IN ('targeted', 'random') AND "sample_size" >= 0);
ALTER TABLE "m7_access_review" ADD CONSTRAINT "m7_access_review_chk"
    CHECK ("users_checked" >= 0 AND "removals" >= 0 AND "removals" <= "users_checked");
ALTER TABLE "m7_backup_restore_test" ADD CONSTRAINT "m7_backup_restore_test_chk"
    CHECK ("rto_minutes" >= 0 AND "rpo_minutes" >= 0
        AND ("reviewed_by_id" IS NULL OR "reviewed_by_id" <> "performed_by_id"));

-- 2.3 Preuves en ajout seulement : une exécution de test ne change que pour consigner sa revue ou
--     son lien de déviation (une seule fois) ; un instantané de matrice, une qualification et les
--     revues techniques sont immuables.
CREATE FUNCTION "m7_test_execution_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF (to_jsonb(NEW) - 'reviewed_by_id' - 'deviation_id') = (to_jsonb(OLD) - 'reviewed_by_id' - 'deviation_id')
       AND (OLD."reviewed_by_id" IS NULL OR NEW."reviewed_by_id" IS NOT DISTINCT FROM OLD."reviewed_by_id")
       AND (OLD."deviation_id" IS NULL OR NEW."deviation_id" IS NOT DISTINCT FROM OLD."deviation_id") THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'BIOVIGIL_APPEND_ONLY: exécution % immuable (seules la revue et la déviation sont consignées)', OLD."id"
        USING ERRCODE = 'P0001';
END;
$$;
CREATE TRIGGER "m7_test_execution_guard" BEFORE UPDATE ON "m7_test_execution"
    FOR EACH ROW EXECUTE FUNCTION "m7_test_execution_guard"();

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m7_traceability_snapshot', 'm7_connector_qualification',
        'm7_audit_trail_review', 'm7_access_review', 'm7_backup_restore_test'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_append_only', t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY['m7_system_inventory_item', 'm7_risk_assessment', 'm7_requirement',
        'm7_user_requirement', 'm7_test_case', 'm7_test_execution', 'm7_release',
        'm7_traceability_snapshot', 'm7_connector_qualification', 'm7_change_request',
        'm7_periodic_review', 'm7_audit_trail_review', 'm7_access_review', 'm7_backup_restore_test'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;
