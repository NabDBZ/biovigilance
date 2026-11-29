-- CreateEnum
CREATE TYPE "M3SourceCode" AS ENUM ('pubmed', 'embase', 'local_journal', 'conference', 'licensor_feed', 'other');

-- CreateEnum
CREATE TYPE "M3AccessMode" AS ENUM ('api', 'manual_import', 'manual_review');

-- CreateEnum
CREATE TYPE "M3StrategyStatus" AS ENUM ('draft', 'in_review', 'approved', 'active', 'retired');

-- CreateEnum
CREATE TYPE "M3TermCategory" AS ENUM ('inn', 'indexed_term', 'synonym', 'chemical_name', 'metabolite', 'brand_name', 'alternative_name', 'drug_class', 'special_situation');

-- CreateEnum
CREATE TYPE "M3RunStatus" AS ENUM ('scheduled', 'running', 'completed', 'failed', 'manual_pending', 'cancelled');

-- CreateEnum
CREATE TYPE "M3DedupeStatus" AS ENUM ('new', 'duplicate_in_run', 'duplicate_prior', 'updated_prior');

-- CreateEnum
CREATE TYPE "M3ScreenLevel" AS ENUM ('L1', 'L2');

-- CreateEnum
CREATE TYPE "M3L1Decision" AS ENUM ('not_relevant', 'relevant_aggregate', 'potential_icsr', 'needs_full_text');

-- CreateEnum
CREATE TYPE "M3NotRelevantReason" AS ENUM ('no_drug_mention', 'no_safety_content', 'animal_or_in_vitro_only', 'other_substance', 'editorial_no_data', 'duplicate_content', 'other');

-- CreateEnum
CREATE TYPE "M3OutcomeType" AS ENUM ('valid_case', 'invalid_case', 'excluded_not_own_product', 'other_mah_product_suspected', 'secondary_data_study', 'signal_candidate', 'asr_relevant', 'not_applicable');

-- CreateEnum
CREATE TYPE "M3MissingCriterion" AS ENUM ('reporter', 'patient', 'suspect_product', 'adverse_reaction');

-- CreateEnum
CREATE TYPE "M3ExclusionCriterion" AS ENUM ('country_of_marketing', 'product_name', 'active_ingredient', 'pharmaceutical_form', 'batch_number', 'marketing_status', 'other_characteristic');

-- CreateEnum
CREATE TYPE "M3Day0Basis" AS ENUM ('notice_retrieval', 'full_text_receipt', 'contractor_receipt', 'author_followup', 'conference_abstract', 'followup_information');

-- CreateEnum
CREATE TYPE "M3AcquisitionChannel" AS ENUM ('open_access', 'subscription', 'pay_per_view', 'document_delivery', 'collective_licence', 'author_copy');

-- CreateEnum
CREATE TYPE "M3HandoffStatus" AS ENUM ('pending', 'sent', 'failed', 'linked_existing');

-- CreateTable
CREATE TABLE "m3_lit_source" (
    "id" UUID NOT NULL,
    "code" "M3SourceCode" NOT NULL,
    "name" TEXT NOT NULL,
    "access_mode" "M3AccessMode" NOT NULL,
    "issn" TEXT,
    "import_formats" TEXT[],
    "review_every_days" INTEGER,
    "licence_id" UUID,
    "indexed_in_pubmed" BOOLEAN,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m3_lit_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_lit_strategy" (
    "id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "M3StrategyStatus" NOT NULL DEFAULT 'draft',
    "frequency_days" INTEGER NOT NULL DEFAULT 7,
    "risk_justification" TEXT,
    "relevance_criteria" TEXT NOT NULL,
    "include_class" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" DATE,
    "effective_to" DATE,
    "document_id" UUID,
    "approved_version_id" UUID,
    "author_id" UUID NOT NULL,
    "approver_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m3_lit_strategy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_lit_strategy_term" (
    "id" UUID NOT NULL,
    "strategy_id" UUID NOT NULL,
    "category" "M3TermCategory" NOT NULL,
    "value" TEXT NOT NULL,
    "language" VARCHAR(2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m3_lit_strategy_term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_lit_strategy_query" (
    "id" UUID NOT NULL,
    "strategy_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "query_text" TEXT NOT NULL,
    "query_hash" CHAR(64) NOT NULL,
    "limits" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m3_lit_strategy_query_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_lit_run" (
    "id" UUID NOT NULL,
    "strategy_id" UUID NOT NULL,
    "query_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "window_from" DATE NOT NULL,
    "window_to" DATE NOT NULL,
    "date_field" VARCHAR(16) NOT NULL,
    "scheduled_for" TIMESTAMPTZ(6) NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "executed_by_id" UUID,
    "status" "M3RunStatus" NOT NULL DEFAULT 'scheduled',
    "reported_count" INTEGER,
    "retrieved_count" INTEGER,
    "new_count" INTEGER,
    "duplicate_count" INTEGER,
    "split_parent_run_id" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "raw_attachment_id" UUID,
    "evidence_attachment_id" UUID,
    "search_record_id" UUID,
    "count_mismatch_justification" TEXT,
    "deadline_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m3_lit_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_article" (
    "id" UUID NOT NULL,
    "pmid" TEXT,
    "doi" TEXT,
    "embase_pui" TEXT,
    "fingerprint" CHAR(64) NOT NULL,
    "title" TEXT NOT NULL,
    "abstract" TEXT,
    "authors" JSONB NOT NULL,
    "corresponding_author_contact" BYTEA,
    "journal" TEXT,
    "pub_year" INTEGER,
    "pub_date" TEXT,
    "language" VARCHAR(8),
    "publication_types" TEXT[],
    "is_conference_abstract" BOOLEAN NOT NULL DEFAULT false,
    "retracted" BOOLEAN NOT NULL DEFAULT false,
    "first_retrieved_at" TIMESTAMPTZ(6) NOT NULL,
    "received_by_contractor_at" TIMESTAMPTZ(6),
    "contractor_partner_id" UUID,
    "metadata_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "m3_article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_article_hit" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "raw_record" JSONB NOT NULL,
    "dedupe_status" "M3DedupeStatus" NOT NULL,
    "matched_by" VARCHAR(16),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m3_article_hit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_screening" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "level" "M3ScreenLevel" NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "decided_at" TIMESTAMPTZ(6) NOT NULL,
    "l1_decision" "M3L1Decision",
    "not_relevant_reason" "M3NotRelevantReason",
    "rationale" TEXT,
    "criteria_checklist" JSONB,
    "qc_sampled" BOOLEAN NOT NULL DEFAULT false,
    "qc_reviewer_id" UUID,
    "qc_decision" "M3L1Decision",
    "qc_agree" BOOLEAN,
    "qc_at" TIMESTAMPTZ(6),
    "superseded_by_id" UUID,

    CONSTRAINT "m3_screening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_article_outcome" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "presentation_ids" UUID[],
    "type" "M3OutcomeType" NOT NULL,
    "patient_index" INTEGER,
    "patient_descriptor" VARCHAR(64),
    "missing_criterion" "M3MissingCriterion",
    "exclusion_criterion" "M3ExclusionCriterion",
    "presumed_own_product" BOOLEAN NOT NULL DEFAULT false,
    "day0" DATE,
    "day0_basis" "M3Day0Basis",
    "day0_override_reason" TEXT,
    "summary" TEXT,
    "meddra_pt_code" INTEGER,
    "meddra_version" VARCHAR(8),
    "proposed_by_id" UUID NOT NULL,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "handoff_status" "M3HandoffStatus",
    "m1_case_id" UUID,
    "m2_signal_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m3_article_outcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_article_copy" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "attachment_id" UUID,
    "acquisition_channel" "M3AcquisitionChannel",
    "licence_id" UUID,
    "open_access_licence" TEXT,
    "requested_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "cost" DECIMAL(10,2),
    "currency" CHAR(3),
    "restrictions" TEXT,
    "shared_with_hc_at" TIMESTAMPTZ(6),
    "shared_with_hc_request_ref" TEXT,
    "translation_attachment_id" UUID,

    CONSTRAINT "m3_article_copy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_copyright_licence" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "allows_regulatory_sharing" BOOLEAN NOT NULL DEFAULT false,
    "max_retention_years" INTEGER,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "contract_document_id" UUID NOT NULL,

    CONSTRAINT "m3_copyright_licence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m3_local_source_review" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "issue_label" TEXT NOT NULL,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "articles_found" INTEGER NOT NULL DEFAULT 0,
    "search_record_id" UUID NOT NULL,
    "evidence_attachment_id" UUID,

    CONSTRAINT "m3_local_source_review_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m3_lit_source_code_name_key" ON "m3_lit_source"("code", "name");

-- CreateIndex
CREATE UNIQUE INDEX "m3_lit_strategy_substance_id_version_key" ON "m3_lit_strategy"("substance_id", "version");

-- CreateIndex
CREATE INDEX "m3_lit_strategy_term_strategy_id_idx" ON "m3_lit_strategy_term"("strategy_id");

-- CreateIndex
CREATE UNIQUE INDEX "m3_lit_strategy_query_strategy_id_source_id_key" ON "m3_lit_strategy_query"("strategy_id", "source_id");

-- CreateIndex
CREATE INDEX "m3_lit_run_strategy_id_source_id_window_to_idx" ON "m3_lit_run"("strategy_id", "source_id", "window_to");

-- CreateIndex
CREATE UNIQUE INDEX "m3_article_pmid_key" ON "m3_article"("pmid");

-- CreateIndex
CREATE UNIQUE INDEX "m3_article_doi_key" ON "m3_article"("doi");

-- CreateIndex
CREATE UNIQUE INDEX "m3_article_embase_pui_key" ON "m3_article"("embase_pui");

-- CreateIndex
CREATE INDEX "m3_article_fingerprint_idx" ON "m3_article"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "m3_article_hit_run_id_article_id_key" ON "m3_article_hit"("run_id", "article_id");

-- CreateIndex
CREATE INDEX "m3_screening_substance_id_level_decided_at_idx" ON "m3_screening"("substance_id", "level", "decided_at");

-- CreateIndex
CREATE INDEX "m3_screening_article_id_substance_id_idx" ON "m3_screening"("article_id", "substance_id");

-- CreateIndex
CREATE INDEX "m3_article_outcome_substance_id_type_idx" ON "m3_article_outcome"("substance_id", "type");

-- CreateIndex
CREATE INDEX "m3_article_outcome_article_id_idx" ON "m3_article_outcome"("article_id");

-- CreateIndex
CREATE INDEX "m3_article_copy_article_id_idx" ON "m3_article_copy"("article_id");

-- CreateIndex
CREATE INDEX "m3_local_source_review_source_id_reviewed_at_idx" ON "m3_local_source_review"("source_id", "reviewed_at");

-- AddForeignKey
ALTER TABLE "m3_lit_strategy_term" ADD CONSTRAINT "m3_lit_strategy_term_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "m3_lit_strategy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m3_lit_strategy_query" ADD CONSTRAINT "m3_lit_strategy_query_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "m3_lit_strategy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "m3_lit_strategy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m3_article_hit" ADD CONSTRAINT "m3_article_hit_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "m3_lit_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m3_article_hit" ADD CONSTRAINT "m3_article_hit_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "m3_article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────────────────────── Partie 2 (SQL brut, lot M3-01) ─────────────────────────

-- 2.1 Clés étrangères vers les entités communes (aucune relation Prisma vers core.prisma).
ALTER TABLE "m3_lit_source" ADD CONSTRAINT "m3_lit_source_licence_xfk" FOREIGN KEY ("licence_id") REFERENCES "m3_copyright_licence"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_substance_xfk" FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_document_xfk" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_approved_version_xfk" FOREIGN KEY ("approved_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_author_xfk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_approver_xfk" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_strategy_query" ADD CONSTRAINT "m3_lit_strategy_query_source_xfk" FOREIGN KEY ("source_id") REFERENCES "m3_lit_source"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_query_xfk" FOREIGN KEY ("query_id") REFERENCES "m3_lit_strategy_query"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_source_xfk" FOREIGN KEY ("source_id") REFERENCES "m3_lit_source"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_split_parent_xfk" FOREIGN KEY ("split_parent_run_id") REFERENCES "m3_lit_run"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_executed_by_xfk" FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_raw_file_xfk" FOREIGN KEY ("raw_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_evidence_file_xfk" FOREIGN KEY ("evidence_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_search_record_xfk" FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_deadline_xfk" FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article" ADD CONSTRAINT "m3_article_contractor_partner_xfk" FOREIGN KEY ("contractor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_article_xfk" FOREIGN KEY ("article_id") REFERENCES "m3_article"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_superseded_xfk" FOREIGN KEY ("superseded_by_id") REFERENCES "m3_screening"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_substance_xfk" FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_reviewer_xfk" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_qc_reviewer_xfk" FOREIGN KEY ("qc_reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_article_xfk" FOREIGN KEY ("article_id") REFERENCES "m3_article"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_substance_xfk" FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_proposed_by_xfk" FOREIGN KEY ("proposed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_confirmed_by_xfk" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_article_xfk" FOREIGN KEY ("article_id") REFERENCES "m3_article"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_licence_xfk" FOREIGN KEY ("licence_id") REFERENCES "m3_copyright_licence"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_file_xfk" FOREIGN KEY ("attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_translation_xfk" FOREIGN KEY ("translation_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_copyright_licence" ADD CONSTRAINT "m3_copyright_licence_contract_xfk" FOREIGN KEY ("contract_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_local_source_review" ADD CONSTRAINT "m3_local_source_review_source_xfk" FOREIGN KEY ("source_id") REFERENCES "m3_lit_source"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_local_source_review" ADD CONSTRAINT "m3_local_source_review_reviewer_xfk" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_local_source_review" ADD CONSTRAINT "m3_local_source_review_search_record_xfk" FOREIGN KEY ("search_record_id") REFERENCES "search_records"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_local_source_review" ADD CONSTRAINT "m3_local_source_review_evidence_xfk" FOREIGN KEY ("evidence_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT;

-- 2.2 Contrôles (§5).
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_window_check" CHECK ("window_to" >= "window_from");
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_counts_check" CHECK (
    COALESCE("reported_count", 0) >= 0 AND COALESCE("retrieved_count", 0) >= 0
    AND COALESCE("new_count", 0) >= 0 AND COALESCE("duplicate_count", 0) >= 0 AND "attempts" >= 0);
-- Une exécution terminée a toujours sa trace de recherche (REQ-M3-008, DC-M3-03).
ALTER TABLE "m3_lit_run" ADD CONSTRAINT "m3_lit_run_completed_search_record_check" CHECK (
    "status" <> 'completed' OR ("search_record_id" IS NOT NULL AND "completed_at" IS NOT NULL));
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_frequency_check" CHECK (
    "frequency_days" >= 1 AND ("frequency_days" <= 14 OR "risk_justification" IS NOT NULL));
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_effective_check" CHECK (
    "effective_to" IS NULL OR "effective_to" >= "effective_from");
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_approver_check" CHECK (
    "approver_id" IS NULL OR "approver_id" <> "author_id");
ALTER TABLE "m3_lit_strategy" ADD CONSTRAINT "m3_lit_strategy_deleted_check" CHECK (
    ("deleted_at" IS NULL) = ("deleted_reason" IS NULL));
ALTER TABLE "m3_lit_strategy_query" ADD CONSTRAINT "m3_lit_strategy_query_hash_check" CHECK ("query_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m3_article" ADD CONSTRAINT "m3_article_fingerprint_check" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m3_article" ADD CONSTRAINT "m3_article_contractor_check" CHECK (
    ("contractor_partner_id" IS NULL) = ("received_by_contractor_at" IS NULL));
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_l1_check" CHECK (
    "level" <> 'L1' OR "l1_decision" IS NOT NULL);
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_not_relevant_check" CHECK (
    "l1_decision" IS DISTINCT FROM 'not_relevant' OR "not_relevant_reason" IS NOT NULL);
-- Séparation des tâches : le second réviseur n'est pas l'auteur de la décision L1.
ALTER TABLE "m3_screening" ADD CONSTRAINT "m3_screening_qc_reviewer_check" CHECK (
    "qc_reviewer_id" IS NULL OR "qc_reviewer_id" <> "reviewer_id");
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_excluded_check" CHECK (
    "type" <> 'excluded_not_own_product' OR "exclusion_criterion" IS NOT NULL);
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_invalid_check" CHECK (
    "type" <> 'invalid_case' OR "missing_criterion" IS NOT NULL);
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_valid_day0_check" CHECK (
    "type" <> 'valid_case' OR ("day0" IS NOT NULL AND "day0_basis" IS NOT NULL));
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_patient_check" CHECK (
    "patient_index" IS NULL OR "patient_index" >= 1);
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_deleted_check" CHECK (
    ("deleted_at" IS NULL) = ("deleted_reason" IS NULL));
-- Un texte intégral téléversé a une voie d'obtention (droits d'auteur, §3.5, REQ-M3-023).
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_channel_check" CHECK (
    "attachment_id" IS NULL OR "acquisition_channel" IS NOT NULL);
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_licence_check" CHECK (
    "attachment_id" IS NULL OR "acquisition_channel" <> 'open_access'
    OR "open_access_licence" IS NOT NULL OR "licence_id" IS NOT NULL);
ALTER TABLE "m3_article_copy" ADD CONSTRAINT "m3_article_copy_cost_check" CHECK (
    "cost" IS NULL OR ("cost" >= 0 AND "currency" IS NOT NULL));
ALTER TABLE "m3_copyright_licence" ADD CONSTRAINT "m3_copyright_licence_validity_check" CHECK (
    "valid_to" IS NULL OR "valid_to" >= "valid_from");
ALTER TABLE "m3_local_source_review" ADD CONSTRAINT "m3_local_source_review_found_check" CHECK ("articles_found" >= 0);

-- 2.3 Une seule stratégie active par substance (index unique partiel).
CREATE UNIQUE INDEX "m3_lit_strategy_one_active_per_substance"
    ON "m3_lit_strategy" ("substance_id") WHERE "status" = 'active' AND "deleted_at" IS NULL;

-- 2.4 Similarité de titre (pg_trgm, proposition de fusion du dédoublonnage, §3.3).
CREATE INDEX "m3_article_title_trgm" ON "m3_article" USING gin ("title" gin_trgm_ops);

-- 2.5 Aucune suppression physique (CLAUDE.md §2) ; preuves de recherche en ajout seulement.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m3_lit_source', 'm3_lit_strategy', 'm3_lit_strategy_term',
        'm3_lit_strategy_query', 'm3_lit_run', 'm3_article', 'm3_article_hit', 'm3_screening',
        'm3_article_outcome', 'm3_article_copy', 'm3_copyright_licence',
        'm3_local_source_review'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;

CREATE TRIGGER "m3_article_hit_append_only" BEFORE UPDATE ON "m3_article_hit"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m3_local_source_review_append_only" BEFORE UPDATE ON "m3_local_source_review"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
