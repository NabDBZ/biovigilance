-- Migration du lot M4-15 : inventaire physique et rapport mensuel RSD (M4 §5 « m4_rsd », ajouté après M4-16) (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4MonthlyReportStatus" AS ENUM ('scheduled', 'draft_generated', 'reconciling', 'ready_for_signature', 'signed', 'submitted', 'revision_required', 'resubmitted');

-- CreateTable
CREATE TABLE "m4_rsd_monthly_report" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "facility_licence_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "is_final" BOOLEAN NOT NULL DEFAULT false,
    "is_nil" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "revision_of_id" UUID,
    "revision_reason" TEXT,
    "source_batch_ids" UUID[],
    "physical_count_id" UUID,
    "template_version" TEXT NOT NULL,
    "document_version_id" UUID,
    "authored_signature_id" UUID,
    "deadline_id" UUID,
    "submission_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "status" "M4MonthlyReportStatus" NOT NULL DEFAULT 'scheduled',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_rsd_monthly_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_rsd_monthly_report_line" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "product_presentation_id" UUID,
    "unit" TEXT NOT NULL,
    "opening" DECIMAL(18,6) NOT NULL,
    "received" DECIMAL(18,6) NOT NULL,
    "produced" DECIMAL(18,6) NOT NULL,
    "sold" DECIMAL(18,6) NOT NULL,
    "imported" DECIMAL(18,6) NOT NULL,
    "exported" DECIMAL(18,6) NOT NULL,
    "destroyed" DECIMAL(18,6) NOT NULL,
    "used" DECIMAL(18,6) NOT NULL,
    "explained_losses" DECIMAL(18,6) NOT NULL,
    "unexplained_or_theft" DECIMAL(18,6) NOT NULL,
    "closing_theoretical" DECIMAL(18,6) NOT NULL,
    "physical_count" DECIMAL(18,6) NOT NULL,
    "variance" DECIMAL(18,6) NOT NULL,
    "variance_incident_ids" UUID[],

    CONSTRAINT "m4_rsd_monthly_report_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_rsd_monthly_report_number_key" ON "m4_rsd_monthly_report"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_rsd_monthly_report_facility_licence_id_period_version_key" ON "m4_rsd_monthly_report"("facility_licence_id", "period", "version");

-- AddForeignKey
ALTER TABLE "m4_rsd_monthly_report_line" ADD CONSTRAINT "m4_rsd_monthly_report_line_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "m4_rsd_monthly_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) ═════════════

ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_revision_of_id_xfk"
    FOREIGN KEY ("revision_of_id") REFERENCES "m4_rsd_monthly_report"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_physical_count_id_xfk"
    FOREIGN KEY ("physical_count_id") REFERENCES "m4_inventory_snapshot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_authored_signature_id_xfk"
    FOREIGN KEY ("authored_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report_line" ADD CONSTRAINT "m4_rsd_monthly_report_line_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_monthly_report_line" ADD CONSTRAINT "m4_rsd_monthly_report_line_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;

-- Contrôles (§3.2 « Rapport mensuel ») : période AAAA-MM ; unité ; rapprochement : théorique =
-- ouverture + mouvements ; écart = physique − théorique ; aucun rapport signé avec un écart non
-- rattaché (REQ-M4-050, REQ-M4-052).
ALTER TABLE "m4_rsd_monthly_report" ADD CONSTRAINT "m4_rsd_monthly_report_period_chk"
    CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "m4_rsd_monthly_report_line" ADD CONSTRAINT "m4_rsd_monthly_report_line_unit_chk"
    CHECK ("unit" IN ('units', 'mg'));
ALTER TABLE "m4_rsd_monthly_report_line" ADD CONSTRAINT "m4_rsd_monthly_report_line_balance_chk"
    CHECK ("closing_theoretical" = "opening" + "received" + "produced" + "imported" - "sold" - "exported"
           - "destroyed" - "used" - "explained_losses" - "unexplained_or_theft"
       AND "variance" = "physical_count" - "closing_theoretical");

CREATE FUNCTION "m4_monthly_report_sign_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IN ('ready_for_signature', 'signed', 'submitted', 'resubmitted')
       AND OLD.status IS DISTINCT FROM NEW.status
       AND EXISTS (SELECT 1 FROM "m4_rsd_monthly_report_line" l
                   WHERE l.report_id = NEW.id AND l.variance <> 0
                     AND cardinality(l.variance_incident_ids) = 0) THEN
        RAISE EXCEPTION 'M4_MONTHLY_UNRECONCILED_VARIANCE: rapport %', NEW.id USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "m4_monthly_report_sign_guarded" BEFORE UPDATE ON "m4_rsd_monthly_report"
    FOR EACH ROW EXECUTE FUNCTION "m4_monthly_report_sign_guard"();
CREATE TRIGGER "m4_monthly_report_no_delete" BEFORE DELETE ON "m4_rsd_monthly_report"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_monthly_report_line_no_delete" BEFORE DELETE ON "m4_rsd_monthly_report_line"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
