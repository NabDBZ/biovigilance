-- Migration du lot M1-02 (propriété M1) : réception, cas et versions de cas.
-- Partie 1 générée par `prisma migrate dev --create-only` après rebasage sur main ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité, REVOKE.

-- CreateEnum
CREATE TYPE "IntakeChannel" AS ENUM ('web_form', 'email', 'phone', 'partner', 'literature', 'quality_complaint', 'canada_vigilance', 'hospital', 'social_media', 'patient_support_program', 'market_research', 'regulatory_foreign', 'other');

-- CreateEnum
CREATE TYPE "IntakeStatus" AS ENUM ('received', 'incomplete', 'valid', 'non_case_information', 'linked_new_case', 'linked_followup', 'duplicate', 'out_of_scope');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('data_entry', 'coding', 'triage', 'medical_review', 'approval', 'submission_pending', 'submitted', 'submission_rejected', 'acknowledged', 'closed_pending_followup', 'nullification_pending', 'nullified', 'closed');

-- CreateEnum
CREATE TYPE "VersionKind" AS ENUM ('initial', 'followup', 'amendment', 'nullification');

-- CreateEnum
CREATE TYPE "VersionStatus" AS ENUM ('draft', 'in_review', 'approved', 'locked');

-- CreateEnum
CREATE TYPE "ReportType" AS ENUM ('spontaneous', 'study', 'other', 'not_available');

-- CreateEnum
CREATE TYPE "SourceNature" AS ENUM ('unsolicited', 'solicited');

-- CreateEnum
CREATE TYPE "SpecialSituation" AS ENUM ('overdose', 'medication_error', 'misuse', 'abuse', 'dependence', 'withdrawal', 'diversion', 'off_label', 'occupational_exposure', 'counterfeit', 'lack_of_efficacy', 'pregnancy_exposure', 'breastfeeding_exposure', 'paternal_exposure', 'expired_product', 'quality_defect', 'accidental_exposure');

-- CreateTable
CREATE TABLE "icsr_intake" (
    "id" UUID NOT NULL,
    "intake_number" TEXT NOT NULL,
    "channel" "IntakeChannel" NOT NULL,
    "source_nature" "SourceNature" NOT NULL DEFAULT 'unsolicited',
    "status" "IntakeStatus" NOT NULL DEFAULT 'received',
    "status_reason" TEXT,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "received_by_user_id" UUID,
    "awareness_party_org_id" UUID NOT NULL,
    "partner_received_at" TIMESTAMPTZ(6),
    "minimum_criteria" JSONB NOT NULL DEFAULT '{}',
    "day0_at" TIMESTAMPTZ(6),
    "external_ref" TEXT,
    "external_ref_type" TEXT,
    "raw_attachment_id" UUID,
    "summary_free" BYTEA,
    "special_situations" "SpecialSituation"[],
    "exclusion_rationale" TEXT,
    "case_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deletion_reason" TEXT,

    CONSTRAINT "icsr_intake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_case" (
    "id" UUID NOT NULL,
    "case_number" TEXT NOT NULL,
    "safety_report_id" TEXT NOT NULL,
    "worldwide_uid" TEXT NOT NULL,
    "first_sender" INTEGER NOT NULL DEFAULT 2,
    "status" "CaseStatus" NOT NULL DEFAULT 'data_entry',
    "report_type" "ReportType" NOT NULL,
    "source_nature" "SourceNature" NOT NULL,
    "initial_receipt_at" TIMESTAMPTZ(6) NOT NULL,
    "day0_at" TIMESTAMPTZ(6) NOT NULL,
    "is_domestic" BOOLEAN NOT NULL,
    "occurrence_country" CHAR(2),
    "primary_source_country" CHAR(2),
    "is_serious" BOOLEAN NOT NULL DEFAULT false,
    "is_unexpected_any_suspect" BOOLEAN NOT NULL DEFAULT false,
    "is_controlled_substance" BOOLEAN NOT NULL DEFAULT false,
    "licensor_partner_id" UUID,
    "cv_aer_number" TEXT,
    "duplicate_of_case_id" UUID,
    "current_version_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "closure_reason" TEXT,
    "nullified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deletion_reason" TEXT,

    CONSTRAINT "icsr_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_case_version" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "kind" "VersionKind" NOT NULL,
    "status" "VersionStatus" NOT NULL DEFAULT 'draft',
    "latest_info_at" TIMESTAMPTZ(6) NOT NULL,
    "significant_new_info" BOOLEAN NOT NULL DEFAULT false,
    "day0_at" TIMESTAMPTZ(6),
    "change_summary" TEXT NOT NULL,
    "nullification_reason" TEXT,
    "meddra_version" TEXT NOT NULL,
    "rsi_version_id" UUID,
    "snapshot" JSONB,
    "snapshot_sha256" CHAR(64),
    "review_signature_id" UUID,
    "approval_signature_id" UUID,
    "locked_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icsr_case_version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "icsr_intake_intake_number_key" ON "icsr_intake"("intake_number");

-- CreateIndex
CREATE INDEX "icsr_intake_status_received_at_idx" ON "icsr_intake"("status", "received_at");

-- CreateIndex
CREATE INDEX "icsr_intake_case_id_idx" ON "icsr_intake"("case_id");

-- CreateIndex
CREATE INDEX "icsr_intake_external_ref_type_external_ref_idx" ON "icsr_intake"("external_ref_type", "external_ref");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_case_case_number_key" ON "icsr_case"("case_number");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_case_safety_report_id_key" ON "icsr_case"("safety_report_id");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_case_current_version_id_key" ON "icsr_case"("current_version_id");

-- CreateIndex
CREATE INDEX "icsr_case_status_idx" ON "icsr_case"("status");

-- CreateIndex
CREATE INDEX "icsr_case_day0_at_idx" ON "icsr_case"("day0_at");

-- CreateIndex
CREATE INDEX "icsr_case_is_serious_is_domestic_idx" ON "icsr_case"("is_serious", "is_domestic");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_case_version_case_id_version_no_key" ON "icsr_case_version"("case_id", "version_no");

-- AddForeignKey
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_duplicate_of_case_id_fkey" FOREIGN KEY ("duplicate_of_case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (non représentable dans Prisma ; 03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (aucune relation Prisma, 01 §3). Suffixe « _xfk » : clé
--     étrangère inter-modules déclarée en SQL seulement (absente du schéma Prisma, donc ignorée
--     par le contrôle de dérive `prisma migrate diff`).
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_received_by_user_id_xfk"
    FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_awareness_party_org_id_xfk"
    FOREIGN KEY ("awareness_party_org_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_raw_attachment_id_xfk"
    FOREIGN KEY ("raw_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_licensor_partner_id_xfk"
    FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_review_signature_id_xfk"
    FOREIGN KEY ("review_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_approval_signature_id_xfk"
    FOREIGN KEY ("approval_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_created_by_id_xfk"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.3 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_number_format_chk"
    CHECK ("intake_number" ~ '^BIO-INT-[0-9]{4}-[0-9]{6}$');
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_valid_has_day0_chk"
    CHECK ("status" NOT IN ('valid', 'linked_new_case', 'linked_followup', 'duplicate') OR "day0_at" IS NOT NULL);
ALTER TABLE "icsr_intake" ADD CONSTRAINT "icsr_intake_external_ref_type_chk"
    CHECK ("external_ref_type" IS NULL
        OR "external_ref_type" IN ('partner_case', 'cv_aer', 'm3_article', 'm4_complaint', 'psp_id'));
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_number_format_chk"
    CHECK ("case_number" ~ '^BIO-ICSR-[0-9]{4}-[0-9]{6}$');
-- C.1.1 : pays-entreprise-numéro, sans tiret dans le segment entreprise (REQ-M1-037)
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_safety_report_id_format_chk"
    CHECK ("safety_report_id" ~ '^CA-BIOMED-[0-9]{10}$');
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_first_sender_chk" CHECK ("first_sender" IN (1, 2));
ALTER TABLE "icsr_case" ADD CONSTRAINT "icsr_case_country_chk"
    CHECK (("occurrence_country" IS NULL OR "occurrence_country" ~ '^[A-Z]{2}$')
       AND ("primary_source_country" IS NULL OR "primary_source_country" ~ '^[A-Z]{2}$'));
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_no_chk" CHECK ("version_no" >= 1);
-- REQ-M1-015 : day0_at IS NULL si et seulement si kind = 'amendment'
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_day0_amendment_chk"
    CHECK (("kind" = 'amendment') = ("day0_at" IS NULL));
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_locked_chk"
    CHECK ((("status" = 'locked') = ("locked_at" IS NOT NULL))
       AND ("locked_at" IS NULL OR ("snapshot" IS NOT NULL AND "snapshot_sha256" IS NOT NULL)));
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_sha256_chk"
    CHECK ("snapshot_sha256" IS NULL OR "snapshot_sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_nullification_chk"
    CHECK ("kind" <> 'nullification' OR "nullification_reason" IS NOT NULL);

-- 2.4 Immuabilité d'une version verrouillée (REQ-M1-031, REQ-M1-032 ; spec §12, contrôle 8).
--     Le verrouillage lui-même (locked_at NULL → valeur) est permis ; ensuite tout UPDATE est refusé.
--     DELETE toujours refusé (aucune suppression physique). S'applique à tous les rôles.
CREATE FUNCTION "icsr_case_version_immutability"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_IMMUTABLE: DELETE refusé sur icsr_case_version (aucune suppression physique)'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD."locked_at" IS NOT NULL THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_IMMUTABLE: version % verrouillée (UPDATE refusé)', OLD."id"
            USING ERRCODE = 'P0001', HINT = 'Créer une nouvelle version (followup, amendment ou nullification).';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "icsr_case_version_immutable" BEFORE UPDATE OR DELETE ON "icsr_case_version"
    FOR EACH ROW EXECUTE FUNCTION "icsr_case_version_immutability"();

-- Garde réutilisée par les tables rattachées à une version (lots M1-03 et M1-04).
CREATE FUNCTION "icsr_assert_version_unlocked"(p_version_id uuid) RETURNS void
    LANGUAGE plpgsql AS $$
BEGIN
    IF p_version_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM "icsr_case_version" WHERE "id" = p_version_id AND "locked_at" IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_IMMUTABLE: version % verrouillée (écriture refusée)', p_version_id
            USING ERRCODE = 'P0001', HINT = 'Créer une nouvelle version (copie à l''écriture).';
    END IF;
END;
$$;

-- Aucune suppression physique des tables racines (déclencheurs de M0 + REVOKE)
CREATE TRIGGER "icsr_intake_no_delete" BEFORE DELETE ON "icsr_intake"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "icsr_case_no_delete" BEFORE DELETE ON "icsr_case"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "icsr_intake_no_truncate" BEFORE TRUNCATE ON "icsr_intake"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "icsr_case_no_truncate" BEFORE TRUNCATE ON "icsr_case"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "icsr_case_version_no_truncate" BEFORE TRUNCATE ON "icsr_case_version"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

-- 2.5 Droits du rôle applicatif (droits par défaut accordés par 0001_core)
REVOKE DELETE, TRUNCATE ON "icsr_intake", "icsr_case", "icsr_case_version" FROM biovigil_app;
