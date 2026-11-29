-- Migration du lot M4-14 : incidents RSD et seuils de perte explicable (M4 §5 « m4_rsd ») (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4RsdIncidentType" AS ENUM ('theft', 'unexplained_loss', 'explained_loss', 'inventory_discrepancy', 'transit_loss', 'licence_permit_loss', 'suspicious_transaction', 'undetermined');

-- CreateEnum
CREATE TYPE "M4RsdIncidentStatus" AS ENUM ('detected', 'qualified', 'police_reported', 'hc_reported', 'recorded', 'investigated', 'amendment_submitted', 'closed', 'not_applicable');

-- CreateTable
CREATE TABLE "m4_rsd_incident" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "facility_licence_id" UUID NOT NULL,
    "type" "M4RsdIncidentType" NOT NULL DEFAULT 'undetermined',
    "knowledge_at" TIMESTAMPTZ(6) NOT NULL,
    "agent_discovered_at" TIMESTAMPTZ(6),
    "day0_at" TIMESTAMPTZ(6) NOT NULL,
    "agent_partner_id" UUID,
    "in_transit" BOOLEAN NOT NULL DEFAULT false,
    "carrier_name" TEXT,
    "tracking_number" TEXT,
    "counterparty_customer_id" UUID,
    "description" TEXT NOT NULL,
    "explanation" TEXT,
    "threshold_id" UUID,
    "police_service" TEXT,
    "police_file_number" TEXT,
    "police_reported_at" TIMESTAMPTZ(6),
    "hc_channel" TEXT,
    "hc_reported_at" TIMESTAMPTZ(6),
    "hc_reference" TEXT,
    "hc_document_version_id" UUID,
    "submission_id" UUID,
    "root_cause" TEXT,
    "capa_ref" TEXT,
    "complaint_id" UUID,
    "m1_case_id" UUID,
    "m1_intake_id" UUID,
    "not_applicable_reason" TEXT,
    "decision_signature_id" UUID,
    "backdated_reason" TEXT,
    "status" "M4RsdIncidentStatus" NOT NULL DEFAULT 'detected',
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_rsd_incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_rsd_incident_line" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "substance_id" UUID NOT NULL,
    "lot_id" UUID,
    "qty_units" INTEGER NOT NULL,
    "qty_base" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "m4_rsd_incident_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_explained_loss_threshold" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "product_presentation_id" UUID,
    "max_percent" DECIMAL(6,4) NOT NULL,
    "max_units" INTEGER,
    "justification_doc_version_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "authored_signature_id" UUID NOT NULL,
    "authored_by_id" UUID NOT NULL,
    "approved_signature_id" UUID,
    "approved_at" TIMESTAMPTZ(6),

    CONSTRAINT "m4_explained_loss_threshold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_rsd_incident_number_key" ON "m4_rsd_incident"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_rsd_incident_m1_intake_id_key" ON "m4_rsd_incident"("m1_intake_id");

-- CreateIndex
CREATE INDEX "m4_rsd_incident_facility_licence_id_status_idx" ON "m4_rsd_incident"("facility_licence_id", "status");

-- AddForeignKey
ALTER TABLE "m4_rsd_incident_line" ADD CONSTRAINT "m4_rsd_incident_line_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "m4_rsd_incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) : clés étrangères, contrôles, aucune suppression ═════════════

ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_agent_partner_id_xfk"
    FOREIGN KEY ("agent_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_counterparty_customer_id_xfk"
    FOREIGN KEY ("counterparty_customer_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_threshold_id_xfk"
    FOREIGN KEY ("threshold_id") REFERENCES "m4_explained_loss_threshold"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_hc_document_version_id_xfk"
    FOREIGN KEY ("hc_document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_complaint_id_xfk"
    FOREIGN KEY ("complaint_id") REFERENCES "m4_complaint"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_decision_signature_id_xfk"
    FOREIGN KEY ("decision_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident_line" ADD CONSTRAINT "m4_rsd_incident_line_substance_id_xfk"
    FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_rsd_incident_line" ADD CONSTRAINT "m4_rsd_incident_line_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_complaint" ADD CONSTRAINT "m4_complaint_rsd_incident_id_xfk"
    FOREIGN KEY ("rsd_incident_id") REFERENCES "m4_rsd_incident"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_justification_doc_version_id_xfk"
    FOREIGN KEY ("justification_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_authored_signature_id_xfk"
    FOREIGN KEY ("authored_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_approved_signature_id_xfk"
    FOREIGN KEY ("approved_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;

ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_authored_by_id_xfk"
    FOREIGN KEY ("authored_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

-- Contrôles (§5) : jour 0 jamais postérieur à la création (REQ-M4-040 à -042) ; jour 0 = connaissance
-- ou découverte par le mandataire si elle est antérieure (QO-34) ; vol déclaré à la police avec
-- n° de dossier ; `not_applicable` justifié et signé (INT-05) ; quantités positives.
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_knowledge_chk"
    CHECK ("knowledge_at" <= "created_at");
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_day0_chk"
    CHECK ("day0_at" <= "knowledge_at");
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_police_chk"
    CHECK ("police_reported_at" IS NULL OR ("police_file_number" IS NOT NULL AND "police_service" IS NOT NULL));
ALTER TABLE "m4_rsd_incident" ADD CONSTRAINT "m4_rsd_incident_not_applicable_chk"
    CHECK ("status" <> 'not_applicable'
           OR (length(trim(coalesce("not_applicable_reason", ''))) > 0 AND "decision_signature_id" IS NOT NULL));
ALTER TABLE "m4_rsd_incident_line" ADD CONSTRAINT "m4_rsd_incident_line_qty_chk"
    CHECK ("qty_units" > 0 AND "qty_base" >= 0);
ALTER TABLE "m4_explained_loss_threshold" ADD CONSTRAINT "m4_explained_loss_threshold_pct_chk"
    CHECK ("max_percent" >= 0 AND "max_percent" <= 100);

CREATE TRIGGER "m4_rsd_incident_no_delete" BEFORE DELETE ON "m4_rsd_incident"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_rsd_incident_line_no_delete" BEFORE DELETE ON "m4_rsd_incident_line"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_explained_loss_threshold_no_delete" BEFORE DELETE ON "m4_explained_loss_threshold"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
