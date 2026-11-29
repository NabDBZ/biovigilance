---
'@biovigil/contracts': minor
---

[M2 suite] Contrats de M2 : tâches de fond `POST /jobs/{job}/run` (accès `service_account`,
`M2_JOBS`, `m2JobParamsSchema`, `m2JobRunResultSchema`) ; l'accès d'une route M2 peut être
`service_account` ; journal de détection
`GET /detection-runs` (`m2DetectionRunListQuerySchema`). ; réunions d'innocuité
`GET /safety-meetings/agenda`, `POST /safety-meetings/{id}/minutes`, `minutesSigned` facultatif. ; veille étrangère
`POST /foreign-watch/inbox/{id}/dismiss` (`m2ForeignWatchItemDismissBodySchema`), `lastRunAt`,
`lastRunStatus`, `nextDueAt` facultatifs dans la vue `ForeignAuthority`. ; PGR `GET /rmps/{id}`,
`POST /rmps/{id}/documents` (`m2RmpDocumentBodySchema`, `M2_RMP_DOCUMENT_KINDS`),
`POST /rmps/{id}/sign-challenge`. ; CRPS
`GET/PATCH /risk-communications/{id}` (`m2RiskCommPatchBodySchema`), `POST /risk-communications/{id}/draft`
(`m2RiskCommDraftBodySchema`), `POST /risk-communications/{id}/sign-challenge`. ; tableau de bord `dossiers`
(état, échéance, responsable, prochaine action), `GET /inspection-packages/{id}`
(`m2InspectionPackageSchema`), types d'entités `m2_inspection_package` et `m2_foreign_watch_item`.
