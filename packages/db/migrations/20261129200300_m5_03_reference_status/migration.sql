-- Migration du lot M5-03 (propriété M5) : état des versions du référentiel des frais et des normes
-- (proposed → active | rejected ; superseded à l'activation d'une version de même date d'effet).
ALTER TABLE "m5_service_standard" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'proposed';
ALTER TABLE "m5_fee_schedule" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'proposed';

-- Une version active a toujours été vérifiée par une 2e personne (REQ-M5-028).
ALTER TABLE "m5_service_standard" ADD CONSTRAINT "m5_service_standard_status_chk"
    CHECK ("status" IN ('proposed', 'active', 'superseded', 'rejected')
       AND ("status" <> 'active' OR "verified_by_id" IS NOT NULL));
ALTER TABLE "m5_fee_schedule" ADD CONSTRAINT "m5_fee_schedule_status_chk"
    CHECK ("status" IN ('proposed', 'active', 'superseded', 'rejected')
       AND ("status" <> 'active' OR "verified_by_id" IS NOT NULL));
