-- IA-01 lot L4 : pipeline de génération de la rédaction assistée du RSA (IA-01 §5.3, §5.4, §7).
-- Tables : exécutions (`ai_draft_run`) et résultats par section (`ai_draft_section`).
-- Aucun champ PII ; aucun texte envoyé au modèle : identifiants et empreintes seulement.
-- Aucune table d'un autre module n'est modifiée (clés étrangères sortantes seulement).
-- Ajout seulement : `ai_draft_section` est immuable ; `ai_draft_run` n'admet que la progression
-- de son état et ses compteurs de fin (déclencheur) ; aucune suppression physique.

-- CreateTable
CREATE TABLE "ai_draft_run" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "snapshot_sha256" CHAR(64) NOT NULL,
    "kind" TEXT NOT NULL,
    "sections" TEXT[],
    "excluded_source_ids" UUID[],
    "requested_by" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "prompts_sha256" CHAR(64) NOT NULL,
    "regeneration_hint_sha256" CHAR(64),
    "state" TEXT NOT NULL DEFAULT 'queued',
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER,
    "failure_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_draft_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_draft_section" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "section_id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "output" JSONB,
    "rejected" JSONB NOT NULL DEFAULT '[]',
    "sentence_count" INTEGER NOT NULL DEFAULT 0,
    "rejected_count" INTEGER NOT NULL DEFAULT 0,
    "failure_reason" TEXT,
    "inputs" JSONB NOT NULL DEFAULT '[]',
    "input_sha256" CHAR(64),
    "instructions_sha256" CHAR(64) NOT NULL,
    "model_id" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_draft_section_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_draft_run_report_id_created_at_idx" ON "ai_draft_run"("report_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_draft_run_state_created_at_idx" ON "ai_draft_run"("state", "created_at");

-- CreateIndex
CREATE INDEX "ai_draft_section_report_id_section_id_created_at_idx" ON "ai_draft_section"("report_id", "section_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_draft_section_run_id_section_id_key" ON "ai_draft_section"("run_id", "section_id");

-- AddForeignKey
ALTER TABLE "ai_draft_section" ADD CONSTRAINT "ai_draft_section_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "ai_draft_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────── Clés étrangères vers le socle et M2 (lecture seule) ───────────────────────────
ALTER TABLE "ai_draft_run" ADD CONSTRAINT "ai_draft_run_report_id_xfk"
    FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_draft_run" ADD CONSTRAINT "ai_draft_run_snapshot_id_xfk"
    FOREIGN KEY ("snapshot_id") REFERENCES "m2_compilation_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_draft_run" ADD CONSTRAINT "ai_draft_run_requested_by_xfk"
    FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_draft_section" ADD CONSTRAINT "ai_draft_section_report_id_xfk"
    FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────── Contraintes ───────────────────────────
ALTER TABLE "ai_draft_run" ADD CONSTRAINT "ai_draft_run_check"
    CHECK ("kind" IN ('full', 'regenerate')
       AND "state" IN ('queued', 'running', 'completed', 'failed')
       AND "provider" IN ('disabled', 'fake', 'bedrock', 'self_hosted')
       AND cardinality("sections") >= 1
       AND "sections" <@ ARRAY['asr.1', 'asr.2', 'asr.3', 'asr.6.1', 'asr.6.2', 'asr.6.3', 'asr.6.4',
                               'asr.6.5', 'asr.6.6', 'asr.6.7', 'asr.7', 'asr.8', 'asr.9']::text[]
       AND ("kind" <> 'regenerate' OR cardinality("sections") = 1)
       AND ("kind" = 'regenerate') = ("regeneration_hint_sha256" IS NOT NULL)
       AND "snapshot_sha256" ~ '^[0-9a-f]{64}$'
       AND "prompts_sha256" ~ '^[0-9a-f]{64}$'
       AND ("regeneration_hint_sha256" IS NULL OR "regeneration_hint_sha256" ~ '^[0-9a-f]{64}$')
       AND "prompt_version" ~ '^[a-z0-9][a-z0-9._-]{0,39}$'
       AND "input_tokens" >= 0 AND "output_tokens" >= 0
       AND ("duration_ms" IS NULL OR "duration_ms" >= 0)
       AND ("failure_reason" IS NULL OR "failure_reason" ~ '^[a-z][a-z0-9_]{0,63}$')
       AND ("state" IN ('completed', 'failed')) = ("finished_at" IS NOT NULL));
ALTER TABLE "ai_draft_section" ADD CONSTRAINT "ai_draft_section_check"
    CHECK ("section_id" IN ('asr.1', 'asr.2', 'asr.3', 'asr.6.1', 'asr.6.2', 'asr.6.3', 'asr.6.4',
                            'asr.6.5', 'asr.6.6', 'asr.6.7', 'asr.7', 'asr.8', 'asr.9')
       AND "state" IN ('generated', 'manual_required', 'failed')
       AND ("state" <> 'generated' OR "output" IS NOT NULL)
       AND ("state" <> 'failed' OR "failure_reason" IS NOT NULL)
       AND jsonb_typeof("rejected") = 'array' AND jsonb_typeof("inputs") = 'array'
       AND "sentence_count" >= 0 AND "rejected_count" >= 0 AND "rejected_count" <= "sentence_count"
       AND ("input_sha256" IS NULL OR "input_sha256" ~ '^[0-9a-f]{64}$')
       AND "instructions_sha256" ~ '^[0-9a-f]{64}$'
       AND "input_tokens" >= 0 AND "output_tokens" >= 0 AND "latency_ms" >= 0
       AND ("failure_reason" IS NULL OR "failure_reason" ~ '^[a-z][a-z0-9_]{0,63}$'));

-- ─────────────────────────── Ajout seulement ───────────────────────────
-- Sections : aucune modification ni suppression.
CREATE TRIGGER "ai_draft_section_append_only" BEFORE UPDATE OR DELETE ON "ai_draft_section"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "ai_draft_section_no_truncate" BEFORE TRUNCATE ON "ai_draft_section"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

-- Exécutions : aucune suppression ; seule la progression de l'état et les compteurs de fin.
CREATE OR REPLACE FUNCTION "ai_draft_run_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'ai_draft_run: % interdit (ajout seulement)', TG_OP USING ERRCODE = 'P0001';
    END IF;
    IF OLD."state" IN ('completed', 'failed') THEN
        RAISE EXCEPTION 'ai_draft_run: état terminal figé' USING ERRCODE = 'P0001';
    END IF;
    IF NOT ((OLD."state" = 'queued' AND NEW."state" IN ('running', 'failed'))
         OR (OLD."state" = 'running' AND NEW."state" IN ('completed', 'failed'))) THEN
        RAISE EXCEPTION 'ai_draft_run: transition % -> % interdite', OLD."state", NEW."state"
            USING ERRCODE = 'P0001';
    END IF;
    IF NEW."id" IS DISTINCT FROM OLD."id"
       OR NEW."report_id" IS DISTINCT FROM OLD."report_id"
       OR NEW."snapshot_id" IS DISTINCT FROM OLD."snapshot_id"
       OR NEW."snapshot_sha256" IS DISTINCT FROM OLD."snapshot_sha256"
       OR NEW."kind" IS DISTINCT FROM OLD."kind"
       OR NEW."sections" IS DISTINCT FROM OLD."sections"
       OR NEW."excluded_source_ids" IS DISTINCT FROM OLD."excluded_source_ids"
       OR NEW."requested_by" IS DISTINCT FROM OLD."requested_by"
       OR NEW."provider" IS DISTINCT FROM OLD."provider"
       OR NEW."prompt_version" IS DISTINCT FROM OLD."prompt_version"
       OR NEW."prompts_sha256" IS DISTINCT FROM OLD."prompts_sha256"
       OR NEW."regeneration_hint_sha256" IS DISTINCT FROM OLD."regeneration_hint_sha256"
       OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
       OR (OLD."started_at" IS NOT NULL AND NEW."started_at" IS DISTINCT FROM OLD."started_at") THEN
        RAISE EXCEPTION 'ai_draft_run: colonne figée modifiée' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "ai_draft_run_guard" BEFORE UPDATE OR DELETE ON "ai_draft_run"
    FOR EACH ROW EXECUTE FUNCTION "ai_draft_run_guard"();
CREATE TRIGGER "ai_draft_run_no_truncate" BEFORE TRUNCATE ON "ai_draft_run"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

-- Une seule exécution active (`queued` ou `running`) par rapport (course entre deux demandes).
CREATE UNIQUE INDEX "ai_draft_run_one_active_per_report"
    ON "ai_draft_run"("report_id") WHERE "state" IN ('queued', 'running');
