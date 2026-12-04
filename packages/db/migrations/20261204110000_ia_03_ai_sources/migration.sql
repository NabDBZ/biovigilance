-- IA-01 lot L3 : sources et passages traçables de la rédaction assistée du RSA (IA-01 §5.2, §6).
-- Tables : documents sources (liste blanche de types publics), texte des pages (référence des
-- décalages pour la visionneuse) et passages citables (chemin de section, pages, décalages).
-- Aucun champ PII. Aucune table d'un autre module n'est modifiée. Ajout seulement : aucune
-- modification ni suppression physique (déclencheurs) ; idempotence par (type, sha256).

-- CreateTable
CREATE TABLE "ai_source_document" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "pmid" TEXT,
    "doi" TEXT,
    "m3_article_id" UUID,
    "document_version_id" UUID,
    "m5_notice_ref" TEXT,
    "title" TEXT NOT NULL,
    "language" VARCHAR(8) NOT NULL,
    "licence" TEXT NOT NULL,
    "url" TEXT,
    "sha256" CHAR(64) NOT NULL,
    "page_count" INTEGER NOT NULL,
    "extractor" TEXT NOT NULL,
    "retrieved_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_source_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_source_page" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "page_number" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,

    CONSTRAINT "ai_source_page_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_source_passage" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "section_path" TEXT[],
    "page_start" INTEGER NOT NULL,
    "page_end" INTEGER NOT NULL,
    "char_start" INTEGER NOT NULL,
    "char_end" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_source_passage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_source_document_pmid_idx" ON "ai_source_document"("pmid");

-- CreateIndex
CREATE INDEX "ai_source_document_m3_article_id_idx" ON "ai_source_document"("m3_article_id");

-- CreateIndex
CREATE INDEX "ai_source_document_document_version_id_idx" ON "ai_source_document"("document_version_id");

-- CreateIndex
CREATE INDEX "ai_source_document_m5_notice_ref_idx" ON "ai_source_document"("m5_notice_ref");

-- CreateIndex
CREATE UNIQUE INDEX "ai_source_document_type_sha256_key" ON "ai_source_document"("type", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "ai_source_page_document_id_page_number_key" ON "ai_source_page"("document_id", "page_number");

-- CreateIndex
CREATE INDEX "ai_source_passage_sha256_idx" ON "ai_source_passage"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "ai_source_passage_document_id_ordinal_key" ON "ai_source_passage"("document_id", "ordinal");

-- AddForeignKey
ALTER TABLE "ai_source_page" ADD CONSTRAINT "ai_source_page_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "ai_source_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_source_passage" ADD CONSTRAINT "ai_source_passage_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "ai_source_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────── Clés étrangères vers le socle (décision M4-00) ───────────────────────────
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_created_by_xfk"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────── Contraintes ───────────────────────────
-- Liste blanche des types de source (IA-01 §5.1 `OutboundGuard`, §3 sources exclues : Embase, PDF
-- sous licence, cas individuels). Tout autre type est refusé par la base.
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_type_check"
    CHECK ("type" IN ('pubmed_abstract', 'pmc_oa_article', 'monograph', 'hc_public_notice', 'snapshot_aggregate'));
-- Référence d'origine obligatoire selon le type.
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_origin_check"
    CHECK (("type" <> 'pubmed_abstract' OR "pmid" IS NOT NULL OR "m3_article_id" IS NOT NULL)
       AND ("type" <> 'pmc_oa_article' OR "pmid" IS NOT NULL OR "doi" IS NOT NULL)
       AND ("type" <> 'monograph' OR "document_version_id" IS NOT NULL)
       AND ("type" <> 'hc_public_notice' OR "m5_notice_ref" IS NOT NULL));
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_sha256_check"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_page_count_check"
    CHECK ("page_count" >= 1);
ALTER TABLE "ai_source_page" ADD CONSTRAINT "ai_source_page_check"
    CHECK ("page_number" >= 1 AND "sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "ai_source_passage" ADD CONSTRAINT "ai_source_passage_check"
    CHECK ("ordinal" >= 0 AND "page_start" >= 1 AND "page_end" >= "page_start"
       AND "char_start" >= 0 AND "char_end" >= 0
       AND ("page_end" > "page_start" OR "char_end" >= "char_start")
       AND "sha256" ~ '^[0-9a-f]{64}$');

-- ─────────────────────────── Ajout seulement ───────────────────────────
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['ai_source_document', 'ai_source_page', 'ai_source_passage'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_append_only', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;
