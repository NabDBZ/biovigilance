-- Migration du lot M6-27 : veille des versions des modèles REP (`M6_REP_VERSION_WATCH`) et lien de
-- la revue signée du rapprochement (complément du lot M6-21). Ajout seulement ; propriété M6.

-- AlterTable
ALTER TABLE "m6_reconciliation" ADD COLUMN "review_signature_id" UUID;

-- CreateTable
CREATE TABLE "m6_rep_version_observation" (
    "id" UUID NOT NULL,
    "template" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "source" TEXT NOT NULL,
    "source_sha256" CHAR(64),
    "changed" BOOLEAN NOT NULL,
    "task_id" UUID,

    CONSTRAINT "m6_rep_version_observation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "m6_rep_version_observation_template_observed_at_idx"
    ON "m6_rep_version_observation"("template", "observed_at");

-- Contrôles (Prisma ignore les CHECK)
ALTER TABLE "m6_rep_version_observation" ADD CONSTRAINT "m6_rep_version_observation_template_chk"
    CHECK ("template" IN ('co', 'rt', 'pi'));
ALTER TABLE "m6_rep_version_observation" ADD CONSTRAINT "m6_rep_version_observation_source_chk"
    CHECK ("source" IN ('seed', 'watch', 'manual'));

-- Aucune suppression physique ; observations en ajout seulement.
CREATE TRIGGER "m6_rep_version_observation_no_delete" BEFORE DELETE ON "m6_rep_version_observation"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m6_rep_version_observation_no_truncate" BEFORE TRUNCATE ON "m6_rep_version_observation"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m6_rep_version_observation_append_only" BEFORE UPDATE ON "m6_rep_version_observation"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
