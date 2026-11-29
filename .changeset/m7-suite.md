---
'@biovigil/contracts': minor
---

[M7-13] `m7ChangeImpactBodySchema`, `m7ChangeImpactSchema` et la route `POST /api/v1/m7/changes/{id}/impact` (analyse d'impact : REQ touchés, tests de régression).

[M7-14] `m7DeviationActionParamsSchema`, `m7DeviationActionBodySchema`, route `POST /api/v1/m7/deviations/{id}/{action}` (`approve`, `apply` d'une déviation planifiée) ; `appliedAt` dans `m7DeviationSchema`.

[M7-16] `M7_SOP_CATALOGUE` (49 PNF du §10.2, `sop-catalogue.ts`), `m7SopCatalogueLoadSchema`, route `POST /api/v1/m7/sops/catalogue`.

[M7-21/22/23] `m7InspectorRequestProvideBodySchema`, `m7InspectorCopyBodySchema`, `m7InspectorCopySchema`, routes `POST /api/v1/m7/inspector-requests/{id}/provide` et `POST /api/v1/m7/sessions/{id}/copies` ; `alert`, `potentialRisk`, `disclaimerKey` dans `m7GvpDashboardSchema`.

[M7-26] `m7RetroEntryBodySchema`, `m7RetroEntrySchema`, `m7ReconciliationBodySchema`, `m7ContinuityTestBodySchema`, `m7OfflineKitSchema` ; routes `POST /continuity/activations/{id}/retro-entries`, `/continuity/retro-entries/{id}/verify`, `/continuity/activations/{id}/reconciliation`, `/continuity/tests`.

[M7-27/28/29] `M7_DOSSIER_KINDS`, `m7DossierQuerySchema`, `m7DossierSchema`, route `GET /api/v1/m7/dossiers` ; `documentId` et `ownerId` nullables dans `m7SopSchema`.
