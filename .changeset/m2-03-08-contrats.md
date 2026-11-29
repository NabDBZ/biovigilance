---
'@biovigil/contracts': minor
---

[M2-03 à M2-17] Contrats de M2 : routes `GET /foreign-actions/{id}` et `POST /foreign-actions/{id}/sign-challenge` ; routes `GET /significant-change-notices/{id}` et `POST /significant-change-notices/{id}/document` ; routes `GET /signals/{id}` et `POST /signals/{id}/sign-challenge` ; route `POST /reports/{id}/note-to-reviewer` ; types de tâches `M2_TASK_TYPES` au manifeste ; import d’exposition avec `dddValue`, `dddUnit`, `strengthPerUnit` facultatifs et routes `GET /exposure-datasets/{id}`, `GET /exposure-datasets/template.csv` ; `approvedAt` et `approvedSignatureId` (facultatifs) dans la vue
`Schedule` ; défis de signature `POST /schedules/{id}/sign-challenge` et
`POST /reports/{id}/sign-challenge` (`m2SignChallengeBodySchema`) ; le manifeste de M2 publie ses
permissions sous la forme stricte `PermissionDef` (les rôles conditionnels restent dans
`M2_PERMISSIONS`), sans quoi le manifeste était refusé au démarrage de l'API.
