---
'@biovigil/contracts': minor
---

[INT-D1] Réauthentification de signature (M0-25, demande `2026-11-28-m0-esign-reauth` §1) : `m0Api.reauthCompleteBodySchema`, `reauthCompleteResponseSchema`, `esignDeclarationTextSchema`, `declarationReauthResponseSchema` et `M0_ESIGN_REAUTH_ROUTES` (`POST /esign/reauth/complete`, `GET /esign/declaration`, `POST /esign/declaration/reauth`). Ajout seulement ; `M0_ROUTES` inchangé.

[INT-D1] Tâches (M0-46, demande `2026-11-28-m0-taches-referentiels-api` §1) : `m0Api.createTaskBodySchema`, `todayTasksQuerySchema`, `todayTasksResponseSchema`, `M0_TASK_EXTRA_ROUTES` (`GET /tasks/today`, `POST /tasks`), déplacés depuis `@biovigil/tasks` (qui les réexporte). `m0Api.M0_ADDED_ROUTES` : endpoints ajoutés par M0-25, M0-42 et M0-46, hors de `M0_ROUTES` (concaténation à décider par M0), servis par l'OpenAPI de l'API.
