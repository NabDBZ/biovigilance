-- Migration du lot M4-13 : pénuries, cessations, absence de vente, demandes des autorités (M4 §5 « m4_shortages ») (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4ShortageStatus" AS ENUM ('signal', 'dismissed', 'confirmed', 'posted_anticipated', 'posted_actual', 'avoided', 'resolved', 'converted_to_discontinuation');

-- CreateEnum
CREATE TYPE "M4ShortageRule" AS ENUM ('anticipated_gt_6m', 'anticipated_le_6m', 'unanticipated');

-- CreateEnum
CREATE TYPE "M4DiscontinuationStatus" AS ENUM ('decided', 'posted', 'effective', 'minister_notified', 'closed', 'withdrawn');

-- CreateTable
CREATE TABLE "m4_shortage_signal" (
    "id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "computed_at" TIMESTAMPTZ(6) NOT NULL,
    "source" TEXT NOT NULL,
    "weeks_of_cover" DECIMAL(8,2) NOT NULL,
    "projected_stockout_date" DATE,
    "inputs_hash" TEXT NOT NULL,

    CONSTRAINT "m4_shortage_signal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_shortage" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "signal_id" UUID,
    "signal_at" TIMESTAMPTZ(6),
    "determined_at" TIMESTAMPTZ(6),
    "identified_at" TIMESTAMPTZ(6),
    "day0_at" TIMESTAMPTZ(6) NOT NULL,
    "rule" "M4ShortageRule",
    "anticipated_start_date" DATE,
    "actual_start_date" DATE,
    "estimated_end_date" DATE,
    "actual_end_date" DATE,
    "reason_code" TEXT,
    "reason_fr" TEXT,
    "reason_en" TEXT,
    "tier3" BOOLEAN NOT NULL DEFAULT false,
    "hps_report_id" TEXT,
    "posted_at" TIMESTAMPTZ(6),
    "posting_evidence_id" UUID,
    "recall_id" UUID,
    "dismiss_justification" TEXT,
    "dismiss_signature_id" UUID,
    "status" "M4ShortageStatus" NOT NULL DEFAULT 'signal',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_shortage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_shortage_update" (
    "id" UUID NOT NULL,
    "shortage_id" UUID NOT NULL,
    "change_type" TEXT NOT NULL,
    "change_identified_at" TIMESTAMPTZ(6) NOT NULL,
    "posted_at" TIMESTAMPTZ(6),
    "payload" JSONB NOT NULL,
    "posting_evidence_id" UUID,

    CONSTRAINT "m4_shortage_update_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_discontinuation" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "decision_at" TIMESTAMPTZ(6) NOT NULL,
    "decision_signature_id" UUID NOT NULL,
    "discontinuation_date" DATE NOT NULL,
    "reason_fr" TEXT NOT NULL,
    "reason_en" TEXT NOT NULL,
    "hps_report_id" TEXT,
    "posted_at" TIMESTAMPTZ(6),
    "latest_expiry_date" DATE,
    "latest_expiry_lot" TEXT,
    "minister_notice_submission_id" UUID,
    "status" "M4DiscontinuationStatus" NOT NULL DEFAULT 'decided',

    CONSTRAINT "m4_discontinuation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_no_sale_watch" (
    "id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "last_sale_at" DATE,
    "period_end_at" DATE,
    "alert_at" DATE,
    "notice_submission_id" UUID,
    "resumed_sale_at" DATE,

    CONSTRAINT "m4_no_sale_watch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_authority_request" (
    "id" UUID NOT NULL,
    "authority" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "entity_ref" TEXT,
    "response_doc_version_id" UUID,
    "submission_id" UUID,

    CONSTRAINT "m4_authority_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "m4_shortage_signal_product_presentation_id_computed_at_idx" ON "m4_shortage_signal"("product_presentation_id", "computed_at");

-- CreateIndex
CREATE UNIQUE INDEX "m4_shortage_number_key" ON "m4_shortage"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_discontinuation_number_key" ON "m4_discontinuation"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_no_sale_watch_product_presentation_id_key" ON "m4_no_sale_watch"("product_presentation_id");

-- AddForeignKey
ALTER TABLE "m4_shortage_update" ADD CONSTRAINT "m4_shortage_update_shortage_id_fkey" FOREIGN KEY ("shortage_id") REFERENCES "m4_shortage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) ═════════════

ALTER TABLE "m4_shortage_signal" ADD CONSTRAINT "m4_shortage_signal_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_signal_id_xfk"
    FOREIGN KEY ("signal_id") REFERENCES "m4_shortage_signal"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_recall_id_xfk"
    FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_posting_evidence_id_xfk"
    FOREIGN KEY ("posting_evidence_id") REFERENCES "attachments"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_dismiss_signature_id_xfk"
    FOREIGN KEY ("dismiss_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_shortage_update" ADD CONSTRAINT "m4_shortage_update_posting_evidence_id_xfk"
    FOREIGN KEY ("posting_evidence_id") REFERENCES "attachments"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_shortage_id_xfk"
    FOREIGN KEY ("shortage_id") REFERENCES "m4_shortage"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_discontinuation" ADD CONSTRAINT "m4_discontinuation_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_discontinuation" ADD CONSTRAINT "m4_discontinuation_decision_signature_id_xfk"
    FOREIGN KEY ("decision_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_discontinuation" ADD CONSTRAINT "m4_discontinuation_minister_notice_submission_id_xfk"
    FOREIGN KEY ("minister_notice_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_no_sale_watch" ADD CONSTRAINT "m4_no_sale_watch_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_no_sale_watch" ADD CONSTRAINT "m4_no_sale_watch_notice_submission_id_xfk"
    FOREIGN KEY ("notice_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_authority_request" ADD CONSTRAINT "m4_authority_request_response_doc_version_id_xfk"
    FOREIGN KEY ("response_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_authority_request" ADD CONSTRAINT "m4_authority_request_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;

-- Contrôles : rejet justifié et signé ; affichage HPS prouvé (n° + capture) ; échéance d'une
-- demande d'autorité postérieure à sa réception.
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_dismiss_chk"
    CHECK ("status" <> 'dismissed' OR (length(trim(coalesce("dismiss_justification", ''))) > 0 AND "dismiss_signature_id" IS NOT NULL));
ALTER TABLE "m4_shortage" ADD CONSTRAINT "m4_shortage_posted_chk"
    CHECK ("posted_at" IS NULL OR ("hps_report_id" IS NOT NULL AND "posting_evidence_id" IS NOT NULL));
ALTER TABLE "m4_authority_request" ADD CONSTRAINT "m4_authority_request_due_chk"
    CHECK ("due_at" > "received_at");

CREATE TRIGGER "m4_shortage_no_delete" BEFORE DELETE ON "m4_shortage"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_discontinuation_no_delete" BEFORE DELETE ON "m4_discontinuation"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_authority_request_no_delete" BEFORE DELETE ON "m4_authority_request"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
