-- Migration du lot M4-07 : rappels (M4 §5 « m4_recalls ») (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4RecallStatus" AS ENUM ('decided', 'hc_notified', 'ready_to_launch', 'in_progress', 'ended', 'final_report_submitted', 'closed', 'cancelled');

-- CreateEnum
CREATE TYPE "M4DistributionLevel" AS ENUM ('importer', 'distributor', 'wholesaler', 'retail_pharmacy', 'hospital', 'clinic', 'practitioner', 'consumer', 'samples', 'export');

-- CreateEnum
CREATE TYPE "M4HcReportType" AS ENUM ('initial_24h', 'additional_info', 'comms_prelaunch', 'additional_comms', 'strategy_72h', 'preliminary_effectiveness', 'final_30d', 'ordered_start', 'ordered_end');

-- CreateTable
CREATE TABLE "m4_recall" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "hha_id" UUID NOT NULL,
    "recall_class" "M4RecallClass" NOT NULL,
    "hc_assigned_class" "M4RecallClass",
    "levels" "M4DistributionLevel"[],
    "retail_exclusion_justification" TEXT,
    "reason" TEXT NOT NULL,
    "problem_identified_at" TIMESTAMPTZ(6) NOT NULL,
    "decision_at" TIMESTAMPTZ(6) NOT NULL,
    "planned_start_at" TIMESTAMPTZ(6) NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "planned_end_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),
    "ordered_by_minister" BOOLEAN NOT NULL DEFAULT false,
    "order_received_at" TIMESTAMPTZ(6),
    "public_communication" BOOLEAN NOT NULL DEFAULT false,
    "causes_shortage" BOOLEAN NOT NULL,
    "shortage_id" UUID,
    "hc_reference" TEXT,
    "hc_phone_notified_at" TIMESTAMPTZ(6),
    "type1_waiver_doc_version_id" UUID,
    "consignees_frozen_at" TIMESTAMPTZ(6),
    "consignees_signature_id" UUID,
    "capa_ref" TEXT,
    "cancel_reason" TEXT,
    "status" "M4RecallStatus" NOT NULL DEFAULT 'decided',
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_recall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_recall_lot" (
    "id" UUID NOT NULL,
    "recall_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "qty_manufactured_or_imported" INTEGER NOT NULL,
    "qty_distributed_ca" INTEGER NOT NULL,
    "qty_exported" INTEGER NOT NULL,
    "qty_on_hand_at_decision" INTEGER NOT NULL,
    "distribution_from" DATE NOT NULL,
    "distribution_to" DATE,
    "qty_returned" INTEGER NOT NULL DEFAULT 0,
    "qty_destroyed" INTEGER NOT NULL DEFAULT 0,
    "qty_consumed_or_unrecoverable" INTEGER NOT NULL DEFAULT 0,
    "qty_unaccounted" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "m4_recall_lot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_recall_hc_report" (
    "id" UUID NOT NULL,
    "recall_id" UUID NOT NULL,
    "type" "M4HcReportType" NOT NULL,
    "deadline_id" UUID,
    "document_version_id" UUID NOT NULL,
    "submission_id" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "hc_request_received_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_recall_hc_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_recall_consignee" (
    "id" UUID NOT NULL,
    "recall_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "level" "M4DistributionLevel" NOT NULL,
    "shipped_by_lot" JSONB NOT NULL,
    "notified_at" TIMESTAMPTZ(6),
    "notification_channel" TEXT,
    "ack_token" TEXT,
    "ack_received_at" TIMESTAMPTZ(6),
    "response" TEXT,
    "qty_reported_on_hand" INTEGER,
    "qty_returned" INTEGER NOT NULL DEFAULT 0,
    "follow_up_count" INTEGER NOT NULL DEFAULT 0,
    "last_follow_up_at" TIMESTAMPTZ(6),
    "return_form_attachment_id" UUID,

    CONSTRAINT "m4_recall_consignee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_recall_communication" (
    "id" UUID NOT NULL,
    "recall_id" UUID NOT NULL,
    "audience" TEXT NOT NULL,
    "language" CHAR(2) NOT NULL,
    "document_version_id" UUID NOT NULL,
    "copy_sent_to_hc_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "m4_recall_communication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_effectiveness_check" (
    "id" UUID NOT NULL,
    "recall_id" UUID NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "performed_by_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "consignees_total" INTEGER NOT NULL,
    "notified" INTEGER NOT NULL,
    "responded" INTEGER NOT NULL,
    "non_responders" INTEGER NOT NULL,
    "result" TEXT NOT NULL,
    "notes" TEXT,

    CONSTRAINT "m4_effectiveness_check_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_mock_recall" (
    "id" UUID NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "lot_id" UUID NOT NULL,
    "hours_to_full_traceability" DECIMAL(6,2) NOT NULL,
    "findings" TEXT NOT NULL,
    "document_version_id" UUID NOT NULL,

    CONSTRAINT "m4_mock_recall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_recall_number_key" ON "m4_recall"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_recall_lot_recall_id_lot_id_key" ON "m4_recall_lot"("recall_id", "lot_id");

-- CreateIndex
CREATE INDEX "m4_recall_hc_report_submission_id_idx" ON "m4_recall_hc_report"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "m4_recall_consignee_ack_token_key" ON "m4_recall_consignee"("ack_token");

-- CreateIndex
CREATE UNIQUE INDEX "m4_recall_consignee_recall_id_customer_id_key" ON "m4_recall_consignee"("recall_id", "customer_id");

-- AddForeignKey
ALTER TABLE "m4_recall_lot" ADD CONSTRAINT "m4_recall_lot_recall_id_fkey" FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m4_recall_hc_report" ADD CONSTRAINT "m4_recall_hc_report_recall_id_fkey" FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m4_recall_consignee" ADD CONSTRAINT "m4_recall_consignee_recall_id_fkey" FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m4_recall_communication" ADD CONSTRAINT "m4_recall_communication_recall_id_fkey" FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m4_effectiveness_check" ADD CONSTRAINT "m4_effectiveness_check_recall_id_fkey" FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) : clés étrangères, contrôles, verrous ═════════════

ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_hha_id_xfk"
    FOREIGN KEY ("hha_id") REFERENCES "m4_health_hazard_assessment"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_type1_waiver_doc_version_id_xfk"
    FOREIGN KEY ("type1_waiver_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_consignees_signature_id_xfk"
    FOREIGN KEY ("consignees_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_lot" ADD CONSTRAINT "m4_recall_lot_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_hc_report" ADD CONSTRAINT "m4_recall_hc_report_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_hc_report" ADD CONSTRAINT "m4_recall_hc_report_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_hc_report" ADD CONSTRAINT "m4_recall_hc_report_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_consignee" ADD CONSTRAINT "m4_recall_consignee_customer_id_xfk"
    FOREIGN KEY ("customer_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_consignee" ADD CONSTRAINT "m4_recall_consignee_return_form_attachment_id_xfk"
    FOREIGN KEY ("return_form_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_recall_communication" ADD CONSTRAINT "m4_recall_communication_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_effectiveness_check" ADD CONSTRAINT "m4_effectiveness_check_performed_by_id_xfk"
    FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_mock_recall" ADD CONSTRAINT "m4_mock_recall_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_mock_recall" ADD CONSTRAINT "m4_mock_recall_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;

-- Contrôles (§3.2) : niveau détaillant exclu ⇒ justification (REQ-M4-008) ; rappel ordonné daté ;
-- lancement après la décision ; langue FR/EN ; un rappel lancé a une liste de destinataires gelée.
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_retail_justification_chk"
    CHECK ('retail_pharmacy' = ANY("levels") OR 'hospital' = ANY("levels") OR 'clinic' = ANY("levels")
           OR length(trim(coalesce("retail_exclusion_justification", ''))) > 0);
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_ordered_chk"
    CHECK (NOT "ordered_by_minister" OR "order_received_at" IS NOT NULL);
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_started_chk"
    CHECK ("started_at" IS NULL OR ("started_at" >= "decision_at" AND "consignees_frozen_at" IS NOT NULL));
ALTER TABLE "m4_recall" ADD CONSTRAINT "m4_recall_cancel_chk"
    CHECK ("status" <> 'cancelled' OR length(trim(coalesce("cancel_reason", ''))) > 0);
ALTER TABLE "m4_recall_communication" ADD CONSTRAINT "m4_recall_communication_language_chk"
    CHECK ("language" IN ('fr', 'en'));
ALTER TABLE "m4_effectiveness_check" ADD CONSTRAINT "m4_effectiveness_check_counts_chk"
    CHECK ("notified" <= "consignees_total" AND "responded" <= "notified");

-- Verrou du lancement en base (REQ-M4-002) : `in_progress` exige une copie des communications
-- transmise à Santé Canada (rapport `comms_prelaunch` envoyé).
CREATE FUNCTION "m4_recall_launch_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'in_progress' AND OLD.status IS DISTINCT FROM 'in_progress' THEN
        IF NOT EXISTS (SELECT 1 FROM "m4_recall_hc_report" r
                       WHERE r.recall_id = NEW.id AND r.type = 'comms_prelaunch' AND r.sent_at IS NOT NULL) THEN
            RAISE EXCEPTION 'M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY: rappel %', NEW.id USING ERRCODE = 'P0001';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "m4_recall_launch_guarded" BEFORE UPDATE ON "m4_recall"
    FOR EACH ROW EXECUTE FUNCTION "m4_recall_launch_guard"();

CREATE TRIGGER "m4_recall_no_delete" BEFORE DELETE ON "m4_recall"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_recall_hc_report_no_delete" BEFORE DELETE ON "m4_recall_hc_report"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_recall_consignee_no_delete" BEFORE DELETE ON "m4_recall_consignee"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_mock_recall_no_delete" BEFORE DELETE ON "m4_mock_recall"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
