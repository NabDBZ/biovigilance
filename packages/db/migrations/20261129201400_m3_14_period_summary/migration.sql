-- Migration du lot M3-14 (propriété M3) : synthèse de la littérature d'une période (REQ-M3-015).
CREATE TABLE "m3_period_summary" (
    "id" UUID NOT NULL,
    "report_id" UUID,
    "substance_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "as_of" TIMESTAMPTZ(6) NOT NULL,
    "coverage_ok" BOOLEAN NOT NULL,
    "gaps" JSONB NOT NULL,
    "counts" JSONB NOT NULL,
    "document_id" UUID,
    "document_version_id" UUID,
    "deadline_id" UUID,
    "ready_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m3_period_summary_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "m3_period_summary_substance_id_period_end_idx" ON "m3_period_summary"("substance_id", "period_end");

ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_substance_xfk" FOREIGN KEY ("substance_id") REFERENCES "substances"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_document_xfk" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_document_version_xfk" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_deadline_xfk" FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT;
ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_period_check" CHECK ("period_end" >= "period_start");
-- Prête = document produit ; une synthèse prête signale toujours sa couverture.
ALTER TABLE "m3_period_summary" ADD CONSTRAINT "m3_period_summary_ready_check" CHECK ("ready_at" IS NULL OR "document_version_id" IS NOT NULL);

CREATE TRIGGER "m3_period_summary_no_delete" BEFORE DELETE ON "m3_period_summary"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m3_period_summary_no_truncate" BEFORE TRUNCATE ON "m3_period_summary"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
