-- M8-02 : statistiques et tableaux de bord consolidés (M8_statistiques.md §5, écarts §17).
-- Tables du module : définitions des indicateurs, faits quotidiens (projection reconstructible),
-- états d'entités, journal des lectures d'agrégats, instantanés, rapports mensuels, exports.
-- Aucun champ PII. Aucune table d'un autre module n'est modifiée. Les identifiants de dimensions
-- de `m8_fact_daily` et `m8_entity_state` (produit, présentation, substance, partenaire) n'ont pas
-- de clé étrangère : projection dérivée et reconstructible, rejouable sans dépendre du référentiel.

-- CreateTable
CREATE TABLE "m8_metric_definition" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title_key" TEXT NOT NULL,
    "description_fr" TEXT NOT NULL,
    "description_en" TEXT NOT NULL,
    "formula" JSONB NOT NULL,
    "source_kind" TEXT NOT NULL,
    "source_ref" TEXT[],
    "period_kind" TEXT NOT NULL,
    "exclusions" JSONB NOT NULL,
    "unit" TEXT NOT NULL,
    "dimensions" TEXT[],
    "owner_role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "document_version_id" UUID,
    "test_fixture_ref" TEXT,
    "hash_sha256" TEXT NOT NULL,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_metric_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_fact_daily" (
    "id" UUID NOT NULL,
    "fact_kind" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "until_day" DATE,
    "product_id" UUID,
    "product_presentation_id" UUID,
    "substance_id" UUID,
    "rsd_schedule" TEXT,
    "partner_id" UUID,
    "protocol_kind" TEXT,
    "protocol_ref" TEXT,
    "rule_code" TEXT,
    "dimension_key" JSONB NOT NULL,
    "value_num" DECIMAL(18,6) NOT NULL,
    "value_den" DECIMAL(18,6),
    "source_event_id" UUID,
    "pull_id" UUID,
    "pulled_day" DATE,
    "as_of" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_fact_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_entity_state" (
    "id" UUID NOT NULL,
    "entity_kind" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "product_presentation_id" UUID,
    "state" TEXT NOT NULL,
    "opened_at" TIMESTAMPTZ(6) NOT NULL,
    "closed_at" TIMESTAMPTZ(6),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "last_event_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_entity_state_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_aggregate_pull" (
    "id" UUID NOT NULL,
    "source_module" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "params_hash" TEXT NOT NULL,
    "as_of" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL,
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "payload_sha256" TEXT,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_aggregate_pull_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_snapshot" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "compare_from" DATE,
    "compare_to" DATE,
    "as_of" TIMESTAMPTZ(6) NOT NULL,
    "audience" TEXT NOT NULL,
    "small_cell_threshold" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "frozen_payload" JSONB,
    "definitions_manifest" JSONB,
    "hash_sha256" TEXT,
    "document_id" UUID,
    "created_by" UUID NOT NULL,
    "superseded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_exec_report" (
    "id" UUID NOT NULL,
    "period_month" TEXT NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "document_version_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "deadline_id" UUID,
    "distributed_at" TIMESTAMPTZ(6),
    "distribution_log" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_exec_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m8_export" (
    "id" UUID NOT NULL,
    "snapshot_id" UUID,
    "query" JSONB NOT NULL,
    "format" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "small_cell_applied" BOOLEAN NOT NULL,
    "file_object_id" UUID NOT NULL,
    "sha256" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m8_export_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "m8_metric_definition_status_idx" ON "m8_metric_definition"("status");

-- CreateIndex
CREATE UNIQUE INDEX "m8_metric_definition_code_version_key" ON "m8_metric_definition"("code", "version");

-- CreateIndex
CREATE INDEX "m8_fact_daily_fact_kind_day_idx" ON "m8_fact_daily"("fact_kind", "day");

-- CreateIndex
CREATE INDEX "m8_fact_daily_pull_id_idx" ON "m8_fact_daily"("pull_id");

-- CreateIndex
CREATE UNIQUE INDEX "m8_entity_state_entity_kind_entity_id_key" ON "m8_entity_state"("entity_kind", "entity_id");

-- CreateIndex
CREATE INDEX "m8_aggregate_pull_source_module_endpoint_as_of_idx" ON "m8_aggregate_pull"("source_module", "endpoint", "as_of");

-- CreateIndex
CREATE UNIQUE INDEX "m8_snapshot_number_key" ON "m8_snapshot"("number");

-- CreateIndex
CREATE INDEX "m8_snapshot_status_idx" ON "m8_snapshot"("status");

-- CreateIndex
CREATE INDEX "m8_exec_report_period_month_idx" ON "m8_exec_report"("period_month");

-- AddForeignKey
ALTER TABLE "m8_exec_report" ADD CONSTRAINT "m8_exec_report_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "m8_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m8_export" ADD CONSTRAINT "m8_export_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "m8_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────── Clés étrangères vers le socle (décision M4-00) ───────────────────────────
ALTER TABLE "m8_metric_definition" ADD CONSTRAINT "m8_metric_definition_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_fact_daily" ADD CONSTRAINT "m8_fact_daily_pull_id_xfk"
    FOREIGN KEY ("pull_id") REFERENCES "m8_aggregate_pull"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_snapshot" ADD CONSTRAINT "m8_snapshot_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_snapshot" ADD CONSTRAINT "m8_snapshot_created_by_xfk"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_snapshot" ADD CONSTRAINT "m8_snapshot_superseded_by_id_xfk"
    FOREIGN KEY ("superseded_by_id") REFERENCES "m8_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_exec_report" ADD CONSTRAINT "m8_exec_report_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_exec_report" ADD CONSTRAINT "m8_exec_report_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_export" ADD CONSTRAINT "m8_export_file_object_id_xfk"
    FOREIGN KEY ("file_object_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m8_export" ADD CONSTRAINT "m8_export_created_by_xfk"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────── Contraintes ───────────────────────────
ALTER TABLE "m8_metric_definition" ADD CONSTRAINT "m8_metric_definition_checks"
    CHECK ("code" ~ '^KPI-M8-[0-9]{3}$' AND "version" >= 1 AND "hash_sha256" ~ '^[0-9a-f]{64}$'
           AND "status" IN ('draft', 'in_review', 'approved', 'retired'));
-- Une seule version approuvée active par code.
CREATE UNIQUE INDEX "m8_metric_definition_one_approved" ON "m8_metric_definition"("code") WHERE "status" = 'approved';

ALTER TABLE "m8_snapshot" ADD CONSTRAINT "m8_snapshot_checks"
    CHECK ("number" ~ '^BIO-STAT-[0-9]{4}-[0-9]{6}$'
           AND "kind" IN ('committee', 'exec_monthly', 'adhoc')
           AND "audience" IN ('internal', 'external')
           AND "status" IN ('draft', 'frozen', 'in_review', 'signed', 'distributed', 'superseded')
           AND "small_cell_threshold" >= 1
           AND "period_from" <= "period_to"
           AND ("status" = 'draft' OR ("frozen_payload" IS NOT NULL AND "definitions_manifest" IS NOT NULL
                                       AND "hash_sha256" ~ '^[0-9a-f]{64}$')));

ALTER TABLE "m8_exec_report" ADD CONSTRAINT "m8_exec_report_checks"
    CHECK ("period_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
           AND "status" IN ('draft', 'in_review', 'signed', 'distributed', 'superseded'));
-- Un seul rapport actif par mois.
CREATE UNIQUE INDEX "m8_exec_report_one_active_per_month" ON "m8_exec_report"("period_month") WHERE "status" <> 'superseded';

ALTER TABLE "m8_export" ADD CONSTRAINT "m8_export_checks"
    CHECK ("format" IN ('csv', 'xlsx', 'pdfa') AND "audience" IN ('internal', 'external')
           AND "sha256" ~ '^[0-9a-f]{64}$');

ALTER TABLE "m8_aggregate_pull" ADD CONSTRAINT "m8_aggregate_pull_checks"
    CHECK ("status" IN ('succeeded', 'failed', 'not_served') AND "row_count" >= 0);

-- Idempotence des projections d'événements : un événement alimente une fois un type de fait.
CREATE UNIQUE INDEX "m8_fact_daily_event_once" ON "m8_fact_daily"("fact_kind", "source_event_id")
    WHERE "source_event_id" IS NOT NULL AND "pull_id" IS NULL;

-- ─────────────────────────── Immutabilité ───────────────────────────
-- Définition approuvée : formule, source, période, exclusions, unité, dimensions et empreinte
-- sont figées ; seul le passage à `retired` est permis (nouvelle version pour toute correction).
CREATE FUNCTION "m8_metric_definition_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: suppression d''une définition d''indicateur refusée (%)', OLD."code"
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD."status" IN ('approved', 'retired') AND (
           NEW."code" IS DISTINCT FROM OLD."code" OR NEW."version" IS DISTINCT FROM OLD."version"
        OR NEW."formula" IS DISTINCT FROM OLD."formula" OR NEW."source_kind" IS DISTINCT FROM OLD."source_kind"
        OR NEW."source_ref" IS DISTINCT FROM OLD."source_ref" OR NEW."period_kind" IS DISTINCT FROM OLD."period_kind"
        OR NEW."exclusions" IS DISTINCT FROM OLD."exclusions" OR NEW."unit" IS DISTINCT FROM OLD."unit"
        OR NEW."dimensions" IS DISTINCT FROM OLD."dimensions" OR NEW."hash_sha256" IS DISTINCT FROM OLD."hash_sha256"
        OR NEW."description_fr" IS DISTINCT FROM OLD."description_fr" OR NEW."description_en" IS DISTINCT FROM OLD."description_en"
        OR (OLD."status" = 'retired' AND NEW."status" IS DISTINCT FROM OLD."status")
        OR (OLD."status" = 'approved' AND NEW."status" NOT IN ('approved', 'retired'))) THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: définition % v% approuvée : créer une nouvelle version', OLD."code", OLD."version"
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m8_metric_definition_guard" BEFORE UPDATE OR DELETE ON "m8_metric_definition"
    FOR EACH ROW EXECUTE FUNCTION "m8_metric_definition_guard"();

-- Instantané : contenu, empreinte, filtres, période et seuil immuables dès qu'il est gelé.
CREATE FUNCTION "m8_snapshot_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: suppression d''un instantané refusée (%)', OLD."number"
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD."status" <> 'draft' AND (
           NEW."number" IS DISTINCT FROM OLD."number" OR NEW."kind" IS DISTINCT FROM OLD."kind"
        OR NEW."filters" IS DISTINCT FROM OLD."filters" OR NEW."period_from" IS DISTINCT FROM OLD."period_from"
        OR NEW."period_to" IS DISTINCT FROM OLD."period_to" OR NEW."compare_from" IS DISTINCT FROM OLD."compare_from"
        OR NEW."compare_to" IS DISTINCT FROM OLD."compare_to" OR NEW."as_of" IS DISTINCT FROM OLD."as_of"
        OR NEW."audience" IS DISTINCT FROM OLD."audience" OR NEW."small_cell_threshold" IS DISTINCT FROM OLD."small_cell_threshold"
        OR NEW."frozen_payload" IS DISTINCT FROM OLD."frozen_payload"
        OR NEW."definitions_manifest" IS DISTINCT FROM OLD."definitions_manifest"
        OR NEW."hash_sha256" IS DISTINCT FROM OLD."hash_sha256" OR NEW."created_by" IS DISTINCT FROM OLD."created_by") THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: instantané % figé : créer un instantané de remplacement', OLD."number"
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m8_snapshot_guard" BEFORE UPDATE OR DELETE ON "m8_snapshot"
    FOR EACH ROW EXECUTE FUNCTION "m8_snapshot_guard"();

-- Rapport mensuel : aucune suppression physique ; le mois et l'instantané sont immuables.
CREATE FUNCTION "m8_exec_report_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: suppression d''un rapport mensuel refusée (%)', OLD."period_month"
            USING ERRCODE = 'P0001';
    END IF;
    IF NEW."period_month" IS DISTINCT FROM OLD."period_month" OR NEW."snapshot_id" IS DISTINCT FROM OLD."snapshot_id" THEN
        RAISE EXCEPTION 'BIOVIGIL_M8_IMMUTABLE: mois et instantané d''un rapport mensuel immuables'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m8_exec_report_guard" BEFORE UPDATE OR DELETE ON "m8_exec_report"
    FOR EACH ROW EXECUTE FUNCTION "m8_exec_report_guard"();

-- Exports et lectures d'agrégats : ajout seulement (traçabilité).
CREATE TRIGGER "m8_export_append_only" BEFORE UPDATE OR DELETE ON "m8_export"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m8_aggregate_pull_append_only" BEFORE UPDATE OR DELETE ON "m8_aggregate_pull"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m8_metric_definition', 'm8_snapshot', 'm8_exec_report', 'm8_export', 'm8_aggregate_pull'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;
