---
'@biovigil/contracts': minor
---

[IA L8] Registre des REQ de M7 : `reqCodeSchema` (et le code de `validation.requirement.changed`) accepte `REQ-IA-NNN` (fonction transverse IA-01, exigences en §13 de la spec) ; module `ia` (et `m8`) admis dans la vue et le filtre des exigences (`m7RequirementSchema`, `m7RequirementListQuerySchema`) et dans les modules de l'analyse d'impact. Ajout seulement (demande `2026-12-04-ia-l8-validation`). Correctif : la route de statut des sections relues (`aiSetReviewSectionStatus`) exige `m2.ai_draft.read` à l'entrée (la permission de la transition, `review` ou `qa`, reste vérifiée par le service) ; le rôle `qa` peut ainsi faire la QA.
