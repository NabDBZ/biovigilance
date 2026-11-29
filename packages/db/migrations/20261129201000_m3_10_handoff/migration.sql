-- Migration du lot M3-10 (propriété M3) : transmission des cas de littérature à M1 (DC-M3-01).
-- Intake M1 créé, file de réessai (tentatives, dernière erreur technique sans PII), instant d'envoi.
ALTER TABLE "m3_article_outcome" ADD COLUMN "m1_intake_id" UUID;
ALTER TABLE "m3_article_outcome" ADD COLUMN "handoff_attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "m3_article_outcome" ADD COLUMN "handoff_error" VARCHAR(100);
ALTER TABLE "m3_article_outcome" ADD COLUMN "handed_off_at" TIMESTAMPTZ(6);

-- Une transmission envoyée a son intake M1 ; une transmission ne vise qu'un cas valide confirmé.
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_handoff_sent_check" CHECK (
    "handoff_status" IS DISTINCT FROM 'sent' OR ("m1_intake_id" IS NOT NULL AND "handed_off_at" IS NOT NULL));
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_handoff_type_check" CHECK (
    "handoff_status" IS NULL OR "type" = 'valid_case');
ALTER TABLE "m3_article_outcome" ADD CONSTRAINT "m3_article_outcome_handoff_attempts_check" CHECK ("handoff_attempts" >= 0);
-- Idempotence côté M3 : un intake M1 n'est rattaché qu'à une issue.
CREATE UNIQUE INDEX "m3_article_outcome_m1_intake_key" ON "m3_article_outcome" ("m1_intake_id") WHERE "m1_intake_id" IS NOT NULL;
