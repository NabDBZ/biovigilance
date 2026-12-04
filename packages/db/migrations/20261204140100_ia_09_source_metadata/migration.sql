-- IA-01 (intégration M0 des demandes L5 et L6) : métadonnées des sources et fichier PDF.
--   - revised_on : date de révision d'une monographie (AAAA-MM-JJ) ;
--   - published_on : date de publication d'un avis ou d'un article (AAAA, AAAA-MM ou AAAA-MM-JJ) ;
--   - bib_* : métadonnées bibliographiques des articles (annexe 7, Vancouver) ; auteurs au format
--     NLM « Nom AB » seulement (jamais d'affiliation, de courriel ni de contact) ;
--   - file_id : PDF de la source dans le stockage objet (empreinte = sha256 de la source) ;
--   - m3_copy_id : copie M3 d'où vient le texte intégral (vue filigranée de M3).
-- Colonnes nulles (ou tableau vide) : les sources existantes, en ajout seulement, restent telles
-- quelles ; la table garde ses déclencheurs d'ajout seulement.
ALTER TABLE "ai_source_document" ADD COLUMN "revised_on" VARCHAR(10);
ALTER TABLE "ai_source_document" ADD COLUMN "published_on" VARCHAR(10);
ALTER TABLE "ai_source_document" ADD COLUMN "bib_authors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ai_source_document" ADD COLUMN "bib_journal" TEXT;
ALTER TABLE "ai_source_document" ADD COLUMN "bib_volume" TEXT;
ALTER TABLE "ai_source_document" ADD COLUMN "bib_issue" TEXT;
ALTER TABLE "ai_source_document" ADD COLUMN "bib_pages" TEXT;
ALTER TABLE "ai_source_document" ADD COLUMN "file_id" UUID;
ALTER TABLE "ai_source_document" ADD COLUMN "m3_copy_id" UUID;

ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_file_id_xfk"
    FOREIGN KEY ("file_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_m3_copy_id_xfk"
    FOREIGN KEY ("m3_copy_id") REFERENCES "m3_article_copy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_revised_on_check"
    CHECK ("revised_on" IS NULL OR "revised_on" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_published_on_check"
    CHECK ("published_on" IS NULL OR "published_on" ~ '^\d{4}(-\d{2}(-\d{2})?)?$');
ALTER TABLE "ai_source_document" ADD CONSTRAINT "ai_source_document_bib_authors_check"
    CHECK (cardinality("bib_authors") <= 100);
