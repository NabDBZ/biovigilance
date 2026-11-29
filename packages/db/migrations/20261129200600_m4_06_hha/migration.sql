-- Migration du lot M4-06 : évaluations des risques pour la santé (ERS, M4 §5) (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4HhaDecision" AS ENUM ('recall', 'no_recall', 'monitor');

-- CreateEnum
CREATE TYPE "M4RecallClass" AS ENUM ('I', 'II', 'III');

-- CreateTable
CREATE TABLE "m4_health_hazard_assessment" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" UUID,
    "hazard" TEXT NOT NULL,
    "exposed_population" TEXT NOT NULL,
    "probability" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "proposed_class" "M4RecallClass",
    "medical_necessity" JSONB NOT NULL,
    "shortage_risk" BOOLEAN NOT NULL,
    "decision" "M4HhaDecision",
    "decided_at" TIMESTAMPTZ(6),
    "decision_signature_id" UUID,
    "document_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_health_hazard_assessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_health_hazard_assessment_number_key" ON "m4_health_hazard_assessment"("number");

-- ═════════════ Partie 2 (SQL brut) ═════════════

ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_health_hazard_assessment_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_health_hazard_assessment_decision_signature_id_xfk"
    FOREIGN KEY ("decision_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_hha_id_xfk"
    FOREIGN KEY ("hha_id") REFERENCES "m4_health_hazard_assessment"("id") ON DELETE RESTRICT;

-- Contrôles (REQ-M4-005, -011) : une décision est datée et signée ; un rappel porte une classe.
ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_hha_decision_signed_chk"
    CHECK ("decision" IS NULL OR ("decided_at" IS NOT NULL AND "decision_signature_id" IS NOT NULL));
ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_hha_recall_class_chk"
    CHECK ("decision" IS DISTINCT FROM 'recall' OR "proposed_class" IS NOT NULL);
ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_hha_probability_chk"
    CHECK ("probability" IN ('low', 'medium', 'high'));
ALTER TABLE "m4_health_hazard_assessment" ADD CONSTRAINT "m4_hha_severity_chk"
    CHECK ("severity" IN ('minor', 'moderate', 'serious', 'life_threatening'));

-- Décision signée figée : plus aucune modification après `decided_at`.
CREATE FUNCTION "m4_hha_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.decided_at IS NOT NULL THEN
        RAISE EXCEPTION 'M4_IMMUTABLE: ERS % décidée et signée', OLD.id USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "m4_hha_decided_immutable" BEFORE UPDATE ON "m4_health_hazard_assessment"
    FOR EACH ROW EXECUTE FUNCTION "m4_hha_guard"();
CREATE TRIGGER "m4_hha_no_delete" BEFORE DELETE ON "m4_health_hazard_assessment"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
