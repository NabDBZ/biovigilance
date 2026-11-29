-- Migration du lot M4-10 : retours et commandes écrites (M4 §5 « m4_returns ») (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4ReturnStatus" AS ENUM ('requested', 'authorized', 'in_transit', 'received', 'quarantined', 'qa_decided', 'restocked', 'pending_destruction', 'returned_to_licensor', 'closed');

-- CreateTable
CREATE TABLE "m4_written_order" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "counterparty_id" UUID NOT NULL,
    "basis" TEXT NOT NULL,
    "for_destruction" BOOLEAN NOT NULL,
    "order_date" DATE NOT NULL,
    "signed_by_person_id" UUID NOT NULL,
    "signature_id" UUID NOT NULL,
    "document_version_id" UUID,
    "lines" JSONB NOT NULL,
    "retention_until" DATE NOT NULL,

    CONSTRAINT "m4_written_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_return" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "recall_id" UUID,
    "controlled" BOOLEAN NOT NULL,
    "written_order_id" UUID,
    "authorization_no" TEXT,
    "received_at" TIMESTAMPTZ(6),
    "received_by_id" UUID,
    "qp_present_person_id" UUID,
    "tamper_evident" BOOLEAN,
    "qa_evaluation" TEXT,
    "qa_decision_by_id" UUID,
    "qa_decision_at" TIMESTAMPTZ(6),
    "disposition" TEXT,
    "incident_id" UUID,
    "status" "M4ReturnStatus" NOT NULL DEFAULT 'requested',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_return_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_return_line" (
    "id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "qty_declared" INTEGER NOT NULL,
    "qty_received" INTEGER,
    "discrepancy" INTEGER,

    CONSTRAINT "m4_return_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_written_order_number_key" ON "m4_written_order"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m4_return_number_key" ON "m4_return"("number");

-- AddForeignKey
ALTER TABLE "m4_return_line" ADD CONSTRAINT "m4_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "m4_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) ═════════════

ALTER TABLE "m4_written_order" ADD CONSTRAINT "m4_written_order_counterparty_id_xfk"
    FOREIGN KEY ("counterparty_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_written_order" ADD CONSTRAINT "m4_written_order_signed_by_person_id_xfk"
    FOREIGN KEY ("signed_by_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_written_order" ADD CONSTRAINT "m4_written_order_signature_id_xfk"
    FOREIGN KEY ("signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_written_order" ADD CONSTRAINT "m4_written_order_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_customer_id_xfk"
    FOREIGN KEY ("customer_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_recall_id_xfk"
    FOREIGN KEY ("recall_id") REFERENCES "m4_recall"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_written_order_id_xfk"
    FOREIGN KEY ("written_order_id") REFERENCES "m4_written_order"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_received_by_id_xfk"
    FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_qp_present_person_id_xfk"
    FOREIGN KEY ("qp_present_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_qa_decision_by_id_xfk"
    FOREIGN KEY ("qa_decision_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_incident_id_xfk"
    FOREIGN KEY ("incident_id") REFERENCES "m4_rsd_incident"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_return_line" ADD CONSTRAINT "m4_return_line_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_destruction_line" ADD CONSTRAINT "m4_destruction_line_return_id_xfk"
    FOREIGN KEY ("return_id") REFERENCES "m4_return"("id") ON DELETE RESTRICT;

-- Contrôles (§5) : retour d'une substance désignée sans commande écrite seulement à l'état
-- `requested` (REQ-M4-059, QO-36) ; réception d'une substance désignée en présence du RQ ou d'un
-- RQS (REQ-M4-062) ; conservation de la commande écrite ≥ 2 ans (art. 87).
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_written_order_chk"
    CHECK ("controlled" = false OR "written_order_id" IS NOT NULL OR "status" = 'requested');
ALTER TABLE "m4_return" ADD CONSTRAINT "m4_return_qp_present_chk"
    CHECK ("controlled" = false OR "received_at" IS NULL OR "qp_present_person_id" IS NOT NULL);
ALTER TABLE "m4_written_order" ADD CONSTRAINT "m4_written_order_retention_chk"
    CHECK ("retention_until" >= "order_date" + interval '2 years');

CREATE TRIGGER "m4_written_order_no_delete" BEFORE DELETE ON "m4_written_order"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
CREATE TRIGGER "m4_return_no_delete" BEFORE DELETE ON "m4_return"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_delete"();
