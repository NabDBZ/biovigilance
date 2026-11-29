---
'@biovigil/contracts': minor
---

[M7-13] `m7ChangeImpactBodySchema`, `m7ChangeImpactSchema` et la route `POST /api/v1/m7/changes/{id}/impact` (analyse d'impact : REQ touchés, tests de régression).

[M7-14] `m7DeviationActionParamsSchema`, `m7DeviationActionBodySchema`, route `POST /api/v1/m7/deviations/{id}/{action}` (`approve`, `apply` d'une déviation planifiée) ; `appliedAt` dans `m7DeviationSchema`.

[M7-16] `M7_SOP_CATALOGUE` (49 PNF du §10.2, `sop-catalogue.ts`), `m7SopCatalogueLoadSchema`, route `POST /api/v1/m7/sops/catalogue`.
