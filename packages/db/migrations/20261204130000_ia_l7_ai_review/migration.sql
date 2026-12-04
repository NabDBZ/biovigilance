-- IA-01 lot L7 : relecture, contrôle qualité et approbation du brouillon de l'assistant (IA-01 §7).
-- Tables : changements de statut par section (`ai_review_event`) et ouvertures de citations
-- (`ai_citation_open`). Aucun champ PII ; aucun texte libre.
-- Aucune table d'un autre module n'est modifiée (clés étrangères sortantes seulement).
-- Ajout seulement : aucune modification ni suppression (déclencheurs).

-- CreateTable
CREATE TABLE "ai_review_event" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "section_id" TEXT NOT NULL,
    "draft_section_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "document_version_id" UUID,
    "section_sha256" CHAR(64),
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_review_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_citation_open" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "passage_id" UUID,
    "source_document_id" UUID,
    "source_type" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "section_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_citation_open_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_review_event_report_id_section_id_created_at_idx" ON "ai_review_event"("report_id", "section_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_citation_open_report_id_user_id_idx" ON "ai_citation_open"("report_id", "user_id");


-- ─────────────────────────── Clés étrangères vers le socle, M2 et les sources (lecture seule) ───────────────────────────
ALTER TABLE "ai_review_event" ADD CONSTRAINT "ai_review_event_report_id_xfk"
    FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_event" ADD CONSTRAINT "ai_review_event_draft_section_id_xfk"
    FOREIGN KEY ("draft_section_id") REFERENCES "ai_draft_section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_event" ADD CONSTRAINT "ai_review_event_actor_id_xfk"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_event" ADD CONSTRAINT "ai_review_event_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_citation_open" ADD CONSTRAINT "ai_citation_open_report_id_xfk"
    FOREIGN KEY ("report_id") REFERENCES "m2_periodic_report"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_citation_open" ADD CONSTRAINT "ai_citation_open_user_id_xfk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- `passage_id` et `source_document_id` ne portent pas de clé étrangère (comme les références de
-- passages de `ai_draft_section.inputs`) : les tables de sources restent tronquables seulement par
-- leur propre déclencheur d'ajout seulement (refus explicite `BIOVIGIL_APPEND_ONLY`).

-- ─────────────────────────── Contraintes ───────────────────────────
ALTER TABLE "ai_review_event" ADD CONSTRAINT "ai_review_event_check"
    CHECK ("section_id" IN ('asr.1', 'asr.2', 'asr.3', 'asr.6.1', 'asr.6.2', 'asr.6.3', 'asr.6.4',
                            'asr.6.5', 'asr.6.6', 'asr.6.7', 'asr.7', 'asr.8', 'asr.9')
       AND "status" IN ('in_review', 'reviewed', 'qa_done')
       AND ("section_sha256" IS NULL OR "section_sha256" ~ '^[0-9a-f]{64}$')
       AND ("status" NOT IN ('reviewed', 'qa_done') OR "section_sha256" IS NOT NULL)
       AND jsonb_typeof("checklist") = 'array');
ALTER TABLE "ai_citation_open" ADD CONSTRAINT "ai_citation_open_check"
    CHECK ("source_type" IN ('pubmed_abstract', 'pmc_oa_article', 'monograph', 'hc_public_notice',
                             'snapshot_aggregate')
       AND ("source_type" = 'snapshot_aggregate') = ("passage_id" IS NULL)
       AND ("passage_id" IS NULL) = ("source_document_id" IS NULL)
       AND "sha256" ~ '^[0-9a-f]{64}$'
       AND ("section_id" IS NULL OR "section_id" IN ('asr.1', 'asr.2', 'asr.3', 'asr.6.1', 'asr.6.2',
            'asr.6.3', 'asr.6.4', 'asr.6.5', 'asr.6.6', 'asr.6.7', 'asr.7', 'asr.8', 'asr.9')));

-- ─────────────────────────── Ajout seulement ───────────────────────────
CREATE TRIGGER "ai_review_event_append_only" BEFORE UPDATE OR DELETE ON "ai_review_event"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "ai_review_event_no_truncate" BEFORE TRUNCATE ON "ai_review_event"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "ai_citation_open_append_only" BEFORE UPDATE OR DELETE ON "ai_citation_open"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "ai_citation_open_no_truncate" BEFORE TRUNCATE ON "ai_citation_open"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
