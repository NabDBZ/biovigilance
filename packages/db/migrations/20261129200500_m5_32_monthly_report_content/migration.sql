-- Migration du lot M5-32 (propriété M5) : contenu généré du rapport mensuel au PDG, stocké en WORM
-- (fichier M0) et haché ; base du rendu PDF/A et de la vérification d'intégrité.
ALTER TABLE "m5_monthly_report" ADD COLUMN "content_file_id" UUID;
ALTER TABLE "m5_monthly_report" ADD COLUMN "content_sha256" TEXT;
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_content_file_id_xfk"
    FOREIGN KEY ("content_file_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m5_monthly_report" ADD CONSTRAINT "m5_monthly_report_content_chk"
    CHECK ("content_sha256" IS NULL OR "content_sha256" ~ '^[0-9a-f]{64}$');
