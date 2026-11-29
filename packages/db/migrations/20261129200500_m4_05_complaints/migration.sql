-- Migration du lot M4-05 : plaintes qualité (M4 §5 « m4_complaints », modèle M4Complaint) (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4ComplaintStatus" AS ENUM ('received', 'triaged', 'investigating', 'licensor_responded', 'under_hha', 'capa', 'closed', 'cancelled');

-- CreateEnum
CREATE TYPE "M4ComplaintCategory" AS ENUM ('quality_defect', 'packaging', 'labelling', 'foreign_matter', 'stability', 'lack_of_effect', 'counterfeit_suspected', 'tampering_suspected', 'missing_or_short_shipment', 'temperature_excursion', 'other');

-- CreateTable
CREATE TABLE "m4_complaint" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "channel" TEXT NOT NULL,
    "reporter_type" TEXT NOT NULL,
    "reporter_name" TEXT,
    "reporter_contact" TEXT,
    "product_presentation_id" UUID NOT NULL,
    "lot_id" UUID,
    "category" "M4ComplaintCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "has_adverse_event" BOOLEAN NOT NULL,
    "m1_case_id" UUID,
    "rsd_relevant" BOOLEAN NOT NULL DEFAULT false,
    "rsd_incident_id" UUID,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "licensor_partner_id" UUID,
    "licensor_notified_at" TIMESTAMPTZ(6),
    "licensor_reference" TEXT,
    "qc_responsible_person_id" UUID,
    "qc_forwarded_at" TIMESTAMPTZ(6),
    "root_cause" TEXT,
    "capa_ref" TEXT,
    "hha_id" UUID,
    "status" "M4ComplaintStatus" NOT NULL DEFAULT 'received',
    "closed_at" TIMESTAMPTZ(6),
    "closure_doc_version_id" UUID,
    "retention_until" DATE,
    "ae_handoff_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m4_complaint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_complaint_number_key" ON "m4_complaint"("number");

-- CreateIndex
CREATE INDEX "m4_complaint_product_presentation_id_lot_id_idx" ON "m4_complaint"("product_presentation_id", "lot_id");

-- ═════════════ Partie 2 (SQL brut) : clés étrangères, contrôles, aucune suppression ═════════════

ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_licensor_partner_id_xfk"
    FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_qc_responsible_person_id_xfk"
    FOREIGN KEY ("qc_responsible_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_closure_doc_version_id_xfk"
    FOREIGN KEY ("closure_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;

-- Une plainte close porte sa date de clôture ; une suppression logique porte son motif.
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_closed_chk"
    CHECK ("status" <> 'closed' OR "closed_at" IS NOT NULL);
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_deleted_reason_chk"
    CHECK ("deleted_at" IS NULL OR length(trim(coalesce("deleted_reason", ''))) > 0);
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_number_chk"
    CHECK ("number" ~ '^BIO-PQ-[0-9]{4}-[0-9]{6}$');

-- Aucune suppression physique d'un enregistrement réglementé (REQ-M4-071).
CREATE FUNCTION "m4_refuse_delete"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'M4_NO_DELETE: suppression physique refusée sur % (suppression logique)', TG_TABLE_NAME
        USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER "m4_complaint_no_delete" BEFORE DELETE ON "m4_complaint"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
