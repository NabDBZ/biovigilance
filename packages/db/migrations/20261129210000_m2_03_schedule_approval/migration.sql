-- Migration M2-03 : approbation signée d'un calendrier de RSA (M2 §3.1, étape 2 : le pv_head
-- approuve par signature `approved`). La signature porte sur l'instantané du calendrier (entité),
-- pas sur une version de document : `approved_document_version_id` reste réservé au document de
-- calendrier signé (export PDF/A, M2-21).

ALTER TABLE "m2_reporting_schedule" ADD COLUMN "approved_at" TIMESTAMPTZ;
ALTER TABLE "m2_reporting_schedule" ADD COLUMN "approved_signature_id" UUID;

ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_approved_signature_id_xfk"
    FOREIGN KEY ("approved_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_reporting_schedule" ADD CONSTRAINT "m2_reporting_schedule_approved_chk"
    CHECK (("approved_at" IS NULL) = ("approved_signature_id" IS NULL));
