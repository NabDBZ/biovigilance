---
'@biovigil/contracts': minor
---

[IA] QO-IA-07 (décision du 2026-12-04) : `SignInput.reasonRecordOnly` et
`SignatureView.reasonRecordOnly` (facultatifs) — raison de signature inscrite à l'enregistrement
(lien indissociable, piste d'audit, écrans internes) mais jamais reproduite dans les rendus du
document (page de signatures du DOCX et du PDF/A). Utilisé pour la mention « Rédaction assistée par
IA », qui ne figure plus dans le rapport remis à Santé Canada. Colonne
`signatures.reason_record_only` (migration `20261204150000_ia_l7_qo07_signature_reason_record_only`).
Demande `docs/contract-requests/2026-12-04-ia-qo07.md`.
