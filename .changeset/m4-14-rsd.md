---
'@biovigil/contracts': minor
---

[M4-05] Motifs d'erreur métier de M4 (`M4_ERROR_REASONS`, `m4ErrorI18nKey`) : codes « 409 » de la spec rendus en `INVALID_STATE`, codes « 422 » en `VALIDATION` (le socle n'a pas de 422 ; demande `2026-11-29-m4-codes-422`). Ajout seulement.

[M4-14] `M4_RSD_THEFT_POLICE_24H` accepte aussi la preuve `entity_state` (heure et n° de dossier du rapport de police consignés sur l'incident), en plus de `manual_with_document`.
