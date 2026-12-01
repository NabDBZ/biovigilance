-- Migration du lot M4-16 : destructions RSD (M4 §5 « m4_rsd », ajouté après M4-14) (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4DestructionStatus" AS ENUM ('planned', 'request_drafted', 'request_signed', 'request_sent', 'authorized', 'refused', 'scheduled', 'performed', 'declaration_signed', 'recorded');

-- CreateTable
CREATE TABLE "m4_destruction" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "facility_licence_id" UUID NOT NULL,
    "mode" TEXT NOT NULL,
    "vendor_partner_id" UUID,
    "method" TEXT NOT NULL,
    "planned_at" TIMESTAMPTZ(6) NOT NULL,
    "request_doc_version_id" UUID,
    "request_signature_id" UUID,
    "request_submission_id" UUID,
    "hc_authorization_ref" TEXT,
    "authorized_at" TIMESTAMPTZ(6),
    "performed_at" TIMESTAMPTZ(6),
    "performer_person_id" UUID,
    "witness1_person_id" UUID,
    "witness2_person_id" UUID,
    "vendor_witness_name" TEXT,
    "qp_present_person_id" UUID,
    "declaration_doc_version_id" UUID,
    "wet_ink_attachment_id" UUID,
    "status" "M4DestructionStatus" NOT NULL DEFAULT 'planned',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_destruction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_destruction_line" (
    "id" UUID NOT NULL,
    "destruction_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "qty_units" INTEGER NOT NULL,
    "qty_base" DECIMAL(18,6),
    "market_value_cad" DECIMAL(14,2),
    "origin" TEXT NOT NULL,
    "return_id" UUID,
    "recall_id" UUID,

    CONSTRAINT "m4_destruction_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_destruction_number_key" ON "m4_destruction"("number");

-- AddForeignKey
ALTER TABLE "m4_destruction_line" ADD CONSTRAINT "m4_destruction_line_destruction_id_fkey" FOREIGN KEY ("destruction_id") REFERENCES "m4_destruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) ═════════════

ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_vendor_partner_id_xfk"
    FOREIGN KEY ("vendor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_request_doc_version_id_xfk"
    FOREIGN KEY ("request_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_request_signature_id_xfk"
    FOREIGN KEY ("request_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_request_submission_id_xfk"
    FOREIGN KEY ("request_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_performer_person_id_xfk"
    FOREIGN KEY ("performer_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_witness1_person_id_xfk"
    FOREIGN KEY ("witness1_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_witness2_person_id_xfk"
    FOREIGN KEY ("witness2_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_qp_present_person_id_xfk"
    FOREIGN KEY ("qp_present_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_declaration_doc_version_id_xfk"
    FOREIGN KEY ("declaration_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_wet_ink_attachment_id_xfk"
    FOREIGN KEY ("wet_ink_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction_line" ADD CONSTRAINT "m4_destruction_line_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction_line" ADD CONSTRAINT "m4_destruction_line_recall_id_xfk"
    FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT;

-- Contrôles (§3.2 « Destruction ») : témoins distincts entre eux et de l'exécutant ; exécution
-- interdite sans autorisation de Santé Canada (REQ-M4-055) ; quantités positives.
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_witnesses_chk"
    CHECK ("witness1_person_id" IS NULL OR "witness2_person_id" IS NULL OR "witness1_person_id" <> "witness2_person_id");
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_performer_chk"
    CHECK ("performer_person_id" IS NULL
           OR ("performer_person_id" IS DISTINCT FROM "witness1_person_id"
               AND "performer_person_id" IS DISTINCT FROM "witness2_person_id"));
ALTER TABLE "m4_destruction" ADD CONSTRAINT "m4_destruction_authorized_chk"
    CHECK ("performed_at" IS NULL OR "authorized_at" IS NOT NULL);
ALTER TABLE "m4_destruction_line" ADD CONSTRAINT "m4_destruction_line_qty_chk" CHECK ("qty_units" > 0);

CREATE TRIGGER "m4_destruction_no_delete" BEFORE DELETE ON "m4_destruction"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_destruction_line_no_delete" BEFORE DELETE ON "m4_destruction_line"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
