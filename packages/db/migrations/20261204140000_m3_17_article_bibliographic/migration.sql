-- M3 (intégration IA-01, demande 2026-12-04-ia-l5-metadonnees-bibliographiques) : métadonnées
-- bibliographiques publiques reçues dans le XML PubMed et jusqu'ici ignorées (abréviation NLM de
-- la revue, volume, numéro, pages). Colonnes nulles, aucune migration de données : les notices
-- existantes les recevront à leur prochaine mise à jour par le connecteur.
ALTER TABLE "m3_article" ADD COLUMN "journal_abbrev" TEXT;
ALTER TABLE "m3_article" ADD COLUMN "volume" TEXT;
ALTER TABLE "m3_article" ADD COLUMN "issue" TEXT;
ALTER TABLE "m3_article" ADD COLUMN "pages" TEXT;
