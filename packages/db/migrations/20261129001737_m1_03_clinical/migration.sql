-- Migration du lot M1-03 (propriété M1) : entités cliniques rattachées à une version de cas.
-- Partie 1 générée par `prisma migrate dev --create-only` après rebasage sur main ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, C.2.r.5 unique, immuabilité.
-- Les champs PII (Bytes) sont chiffrés par l'application (PiiCrypto) avant écriture.

-- CreateEnum
CREATE TYPE "ReporterQualification" AS ENUM ('physician', 'pharmacist', 'other_hcp', 'lawyer', 'consumer', 'unknown');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('male', 'female', 'unknown', 'masked');

-- CreateEnum
CREATE TYPE "AgeUnit" AS ENUM ('year', 'month', 'week', 'day', 'hour', 'decade');

-- CreateEnum
CREATE TYPE "AgeGroup" AS ENUM ('neonate', 'infant', 'child', 'adolescent', 'adult', 'elderly');

-- CreateEnum
CREATE TYPE "DrugRole" AS ENUM ('suspect', 'concomitant', 'interacting', 'not_administered');

-- CreateEnum
CREATE TYPE "ActionTaken" AS ENUM ('withdrawn', 'dose_reduced', 'dose_increased', 'dose_not_changed', 'unknown', 'not_applicable');

-- CreateEnum
CREATE TYPE "Outcome" AS ENUM ('recovered', 'recovering', 'not_recovered', 'recovered_with_sequelae', 'fatal', 'unknown');

-- CreateEnum
CREATE TYPE "Rechallenge" AS ENUM ('yes_recurred', 'yes_not_recurred', 'yes_unknown', 'not_done');

-- CreateEnum
CREATE TYPE "CausalityMethod" AS ENUM ('who_umc', 'naranjo', 'global_introspection', 'reporter_opinion', 'other');

-- CreateTable
CREATE TABLE "icsr_reporter" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "title" BYTEA,
    "given_name" BYTEA,
    "family_name" BYTEA,
    "name_hmac" TEXT,
    "organisation" TEXT,
    "department" TEXT,
    "street" BYTEA,
    "city" TEXT,
    "province" TEXT,
    "postcode" BYTEA,
    "phone" BYTEA,
    "email" BYTEA,
    "country" CHAR(2),
    "qualification" "ReporterQualification" NOT NULL,
    "is_primary_for_regulatory" BOOLEAN NOT NULL DEFAULT false,
    "consent_to_contact" BOOLEAN,
    "preferred_language" CHAR(2),

    CONSTRAINT "icsr_reporter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_patient" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "initials" BYTEA,
    "initials_hmac" TEXT,
    "record_numbers" BYTEA,
    "has_record_number" BOOLEAN NOT NULL DEFAULT false,
    "birth_date" BYTEA,
    "birth_date_hmac" TEXT,
    "age_at_onset_value" DECIMAL(6,2),
    "age_at_onset_unit" "AgeUnit",
    "gestation_at_onset" JSONB,
    "age_group" "AgeGroup",
    "weight_kg" DECIMAL(6,2),
    "height_cm" DECIMAL(5,1),
    "sex" "Sex" NOT NULL DEFAULT 'unknown',
    "last_menstrual_date" BYTEA,
    "medical_history_text" TEXT,
    "concomitant_therapies" BOOLEAN,
    "death_date" BYTEA,
    "autopsy_done" BOOLEAN,
    "parent" BYTEA,

    CONSTRAINT "icsr_patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_medical_history" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "meddra_version" TEXT NOT NULL,
    "llt_code" INTEGER NOT NULL,
    "start_date" TEXT,
    "continuing" BOOLEAN,
    "end_date" TEXT,
    "comments" TEXT,
    "family_history" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "icsr_medical_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_past_drug" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "name_as_reported" TEXT NOT NULL,
    "start_date" TEXT,
    "end_date" TEXT,
    "indication_llt" INTEGER,
    "reaction_llt" INTEGER,
    "meddra_version" TEXT,

    CONSTRAINT "icsr_past_drug_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_death_cause" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "meddra_version" TEXT NOT NULL,
    "llt_code" INTEGER NOT NULL,
    "free_text" TEXT,

    CONSTRAINT "icsr_death_cause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_product" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" "DrugRole" NOT NULL,
    "is_biomed_product" BOOLEAN NOT NULL,
    "product_presentation_id" UUID,
    "product_id" UUID,
    "name_as_reported" TEXT NOT NULL,
    "substances" JSONB NOT NULL DEFAULT '[]',
    "country_obtained" CHAR(2),
    "authorisation_number" TEXT,
    "authorisation_country" CHAR(2),
    "mah_name" TEXT,
    "cumulative_dose" JSONB,
    "gestation_at_exposure" JSONB,
    "action_taken" "ActionTaken",
    "additional_info_codes" INTEGER[],
    "additional_info_text" TEXT,

    CONSTRAINT "icsr_product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_dosage" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "dose_value" DECIMAL(12,4),
    "dose_unit" TEXT,
    "number_of_units" INTEGER,
    "interval_value" DECIMAL(8,2),
    "interval_unit" TEXT,
    "start_date" TEXT,
    "end_date" TEXT,
    "batch_lot" TEXT,
    "dosage_text" TEXT,
    "dose_form_text" TEXT,
    "dose_form_term_id" TEXT,
    "dose_form_term_id_ver" TEXT,
    "route_text" TEXT,
    "route_term_id" TEXT,
    "route_term_id_ver" TEXT,
    "parent_route_term_id" TEXT,

    CONSTRAINT "icsr_dosage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_indication" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "as_reported" TEXT,
    "meddra_version" TEXT,
    "llt_code" INTEGER,

    CONSTRAINT "icsr_indication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_reaction" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "verbatim" TEXT NOT NULL,
    "verbatim_language" CHAR(3) NOT NULL,
    "translation" TEXT,
    "meddra_version" TEXT NOT NULL,
    "llt_code" INTEGER NOT NULL,
    "pt_code" INTEGER NOT NULL,
    "primary_soc_code" INTEGER NOT NULL,
    "term_highlighted" INTEGER,
    "serious_death" BOOLEAN NOT NULL DEFAULT false,
    "serious_life_threat" BOOLEAN NOT NULL DEFAULT false,
    "serious_hospital" BOOLEAN NOT NULL DEFAULT false,
    "serious_disability" BOOLEAN NOT NULL DEFAULT false,
    "serious_congenital" BOOLEAN NOT NULL DEFAULT false,
    "serious_other_medical" BOOLEAN NOT NULL DEFAULT false,
    "seriousness_source" TEXT NOT NULL,
    "start_date" TEXT,
    "end_date" TEXT,
    "duration" JSONB,
    "outcome" "Outcome" NOT NULL DEFAULT 'unknown',
    "medically_confirmed" BOOLEAN,
    "country" CHAR(2),

    CONSTRAINT "icsr_reaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_test" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "test_date" TEXT,
    "meddra_version" TEXT,
    "llt_code" INTEGER,
    "test_name_free" TEXT,
    "result_code" INTEGER,
    "result_value" TEXT,
    "result_unit" TEXT,
    "normal_low" TEXT,
    "normal_high" TEXT,
    "comments" TEXT,
    "more_info" BOOLEAN,

    CONSTRAINT "icsr_test_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_causality" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "reaction_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "method" "CausalityMethod" NOT NULL,
    "result" TEXT NOT NULL,
    "reasonable_possibility" BOOLEAN NOT NULL,
    "onset_from_start" JSONB,
    "onset_from_last_dose" JSONB,
    "rechallenge" "Rechallenge",
    "dechallenge" TEXT,
    "assessed_by_id" UUID,
    "assessed_at" TIMESTAMPTZ(6),

    CONSTRAINT "icsr_causality_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_narrative" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "document_version_id" UUID,
    "narrative_en" TEXT NOT NULL,
    "narrative_fr" TEXT,
    "reporter_comments" TEXT,
    "sender_diagnosis" JSONB,
    "sender_comments" TEXT,

    CONSTRAINT "icsr_narrative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_literature_ref" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "citation" TEXT NOT NULL,
    "doi" TEXT,
    "m3_article_id" UUID,
    "attachment_id" UUID,

    CONSTRAINT "icsr_literature_ref_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_study" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "registrations" JSONB,
    "study_name" TEXT,
    "sponsor_study_no" TEXT,
    "study_type_code" INTEGER,
    "program_type" TEXT,

    CONSTRAINT "icsr_study_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_attachment_link" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "attachment_id" UUID NOT NULL,
    "document_title" TEXT NOT NULL,
    "include_in_e2b" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "icsr_attachment_link_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_case_flag" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "situation" "SpecialSituation" NOT NULL,
    "m4_notified_at" TIMESTAMPTZ(6),

    CONSTRAINT "icsr_case_flag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "icsr_reporter_name_hmac_idx" ON "icsr_reporter"("name_hmac");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_reporter_case_version_id_seq_key" ON "icsr_reporter"("case_version_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_patient_case_version_id_key" ON "icsr_patient"("case_version_id");

-- CreateIndex
CREATE INDEX "icsr_patient_initials_hmac_idx" ON "icsr_patient"("initials_hmac");

-- CreateIndex
CREATE INDEX "icsr_patient_birth_date_hmac_idx" ON "icsr_patient"("birth_date_hmac");

-- CreateIndex
CREATE INDEX "icsr_product_product_presentation_id_idx" ON "icsr_product"("product_presentation_id");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_product_case_version_id_seq_key" ON "icsr_product"("case_version_id", "seq");

-- CreateIndex
CREATE INDEX "icsr_dosage_batch_lot_idx" ON "icsr_dosage"("batch_lot");

-- CreateIndex
CREATE INDEX "icsr_reaction_pt_code_idx" ON "icsr_reaction"("pt_code");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_reaction_case_version_id_seq_key" ON "icsr_reaction"("case_version_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_causality_case_version_id_product_id_reaction_id_sourc_key" ON "icsr_causality"("case_version_id", "product_id", "reaction_id", "source");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_narrative_case_version_id_key" ON "icsr_narrative"("case_version_id");

-- CreateIndex
CREATE INDEX "icsr_literature_ref_doi_idx" ON "icsr_literature_ref"("doi");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_study_case_version_id_key" ON "icsr_study"("case_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_case_flag_case_version_id_situation_key" ON "icsr_case_flag"("case_version_id", "situation");

-- AddForeignKey
ALTER TABLE "icsr_reporter" ADD CONSTRAINT "icsr_reporter_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_patient" ADD CONSTRAINT "icsr_patient_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_medical_history" ADD CONSTRAINT "icsr_medical_history_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "icsr_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_past_drug" ADD CONSTRAINT "icsr_past_drug_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "icsr_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_death_cause" ADD CONSTRAINT "icsr_death_cause_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "icsr_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_product" ADD CONSTRAINT "icsr_product_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_dosage" ADD CONSTRAINT "icsr_dosage_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "icsr_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_indication" ADD CONSTRAINT "icsr_indication_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "icsr_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_test" ADD CONSTRAINT "icsr_test_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "icsr_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_reaction_id_fkey" FOREIGN KEY ("reaction_id") REFERENCES "icsr_reaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_narrative" ADD CONSTRAINT "icsr_narrative_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_literature_ref" ADD CONSTRAINT "icsr_literature_ref_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_study" ADD CONSTRAINT "icsr_study_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_attachment_link" ADD CONSTRAINT "icsr_attachment_link_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_case_flag" ADD CONSTRAINT "icsr_case_flag_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (suffixe _xfk : absentes du schéma Prisma)
ALTER TABLE "icsr_product" ADD CONSTRAINT "icsr_product_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_product" ADD CONSTRAINT "icsr_product_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_assessed_by_id_xfk"
    FOREIGN KEY ("assessed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_narrative" ADD CONSTRAINT "icsr_narrative_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_literature_ref" ADD CONSTRAINT "icsr_literature_ref_attachment_id_xfk"
    FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_attachment_link" ADD CONSTRAINT "icsr_attachment_link_attachment_id_xfk"
    FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "icsr_reporter" ADD CONSTRAINT "icsr_reporter_country_chk"
    CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_seriousness_source_chk"
    CHECK ("seriousness_source" IN ('reporter', 'company', 'both'));
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_term_highlighted_chk"
    CHECK ("term_highlighted" IS NULL OR "term_highlighted" BETWEEN 1 AND 4);
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_language_chk"
    CHECK ("verbatim_language" ~ '^[a-z]{3}$');
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_dates_chk"
    CHECK (("start_date" IS NULL OR "start_date" ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$')
       AND ("end_date" IS NULL OR "end_date" ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'));
ALTER TABLE "icsr_reaction" ADD CONSTRAINT "icsr_reaction_meddra_chk"
    CHECK ("llt_code" BETWEEN 10000000 AND 99999999 AND "pt_code" BETWEEN 10000000 AND 99999999);
ALTER TABLE "icsr_product" ADD CONSTRAINT "icsr_product_additional_info_chk"
    CHECK ("additional_info_codes" <@ ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
ALTER TABLE "icsr_death_cause" ADD CONSTRAINT "icsr_death_cause_kind_chk"
    CHECK ("kind" IN ('reported', 'autopsy'));
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_source_chk"
    CHECK ("source" IN ('reporter', 'company', 'regulator'));
ALTER TABLE "icsr_causality" ADD CONSTRAINT "icsr_causality_dechallenge_chk"
    CHECK ("dechallenge" IS NULL OR "dechallenge" IN ('positive', 'negative', 'unknown', 'na'));
ALTER TABLE "icsr_study" ADD CONSTRAINT "icsr_study_program_type_chk"
    CHECK ("program_type" IS NULL OR "program_type" IN ('psp', 'market_research', 'nis'));
ALTER TABLE "icsr_narrative" ADD CONSTRAINT "icsr_narrative_en_not_blank_chk"
    CHECK (length(btrim("narrative_en")) > 0);

-- 2.3 C.2.r.5 : au plus un déclarant « source principale » par version (REQ-M1-037).
--     Le minimum (exactement un) est contrôlé par le service et par le validateur E2B.
--     Déclencheur plutôt qu'index partiel : Prisma 6 ne représente pas les index partiels.
CREATE FUNCTION "icsr_reporter_single_primary"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."is_primary_for_regulatory" AND EXISTS (
        SELECT 1 FROM "icsr_reporter"
         WHERE "case_version_id" = NEW."case_version_id" AND "is_primary_for_regulatory" AND "id" <> NEW."id"
    ) THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_PRIMARY_REPORTER: une seule source principale (C.2.r.5) par version'
            USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "icsr_reporter_single_primary" BEFORE INSERT OR UPDATE ON "icsr_reporter"
    FOR EACH ROW EXECUTE FUNCTION "icsr_reporter_single_primary"();

-- 2.4 Immuabilité des lignes rattachées à une version verrouillée (copie à l'écriture).
--     TG_ARGV[0] : « version » (colonne case_version_id), « patient » (patient_id) ou « product »
--     (product_id). INSERT, UPDATE (ancienne et nouvelle version) et DELETE sont contrôlés.
CREATE FUNCTION "icsr_version_child_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_mode text := TG_ARGV[0];
    v_row  jsonb;
    v_ver  uuid;
BEGIN
    FOREACH v_row IN ARRAY ARRAY[
        CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
        CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END
    ] LOOP
        CONTINUE WHEN v_row IS NULL;
        IF v_mode = 'version' THEN
            v_ver := (v_row ->> 'case_version_id')::uuid;
        ELSIF v_mode = 'patient' THEN
            SELECT "case_version_id" INTO v_ver FROM "icsr_patient" WHERE "id" = (v_row ->> 'patient_id')::uuid;
        ELSIF v_mode = 'product' THEN
            SELECT "case_version_id" INTO v_ver FROM "icsr_product" WHERE "id" = (v_row ->> 'product_id')::uuid;
        ELSE
            RAISE EXCEPTION 'icsr_version_child_guard: mode inconnu %', v_mode;
        END IF;
        PERFORM "icsr_assert_version_unlocked"(v_ver);
    END LOOP;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DO $$
DECLARE
    t record;
BEGIN
    FOR t IN SELECT * FROM (VALUES
        ('icsr_reporter', 'version'), ('icsr_patient', 'version'), ('icsr_product', 'version'),
        ('icsr_reaction', 'version'), ('icsr_test', 'version'), ('icsr_causality', 'version'),
        ('icsr_narrative', 'version'), ('icsr_literature_ref', 'version'), ('icsr_study', 'version'),
        ('icsr_attachment_link', 'version'), ('icsr_case_flag', 'version'),
        ('icsr_medical_history', 'patient'), ('icsr_past_drug', 'patient'), ('icsr_death_cause', 'patient'),
        ('icsr_dosage', 'product'), ('icsr_indication', 'product')
    ) AS v(tbl, mode) LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "icsr_version_child_guard"(%L)',
            t.tbl || '_version_lock', t.tbl, t.mode);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t.tbl || '_no_truncate', t.tbl);
        EXECUTE format('REVOKE TRUNCATE ON %I FROM biovigil_app', t.tbl);
    END LOOP;
END;
$$;
