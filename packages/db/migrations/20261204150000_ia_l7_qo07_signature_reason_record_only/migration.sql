-- IA-01, décision QO-IA-07 (2026-12-04) : la mention « Rédaction assistée par IA » reste inscrite
-- avec la signature (raison, lien indissociable, piste d'audit) mais n'est pas reproduite dans le
-- rapport remis à Santé Canada (page de signatures du DOCX et du PDF/A).
--   - reason_record_only : vrai si la raison n'est pas reproduite dans les rendus du document.
-- Demande de contrat : docs/contract-requests/2026-12-04-ia-qo07.md (table M0 `signatures`).
-- Colonne non nulle, faux par défaut : les signatures existantes gardent leur comportement (raison
-- imprimée). Le déclencheur d'ajout seulement (`biovigil_signatures_guard`) fige aussi cette
-- colonne : seule l'invalidation reste permise.
ALTER TABLE "signatures" ADD COLUMN "reason_record_only" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "signatures"
    ADD CONSTRAINT "signatures_reason_record_only_chk"
    CHECK (NOT "reason_record_only" OR "reason" IS NOT NULL);
