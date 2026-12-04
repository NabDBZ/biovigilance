# Changelog — @biovigil/worker

## Non publié — [IA] IA-01 L4 : file `m2.ai_draft`

- `m2/ai-draft-queue.ts` : file répétée (défaut 30 s, `M2_AI_DRAFT_EVERY_MS`) qui appelle
  `POST /api/v1/m2/ai-drafts/process` avec le jeton de service de M2 ; branchée dans `modules/m2.ts`.

## Non publié — M0-52 : sauvegarde et restauration

- `src/m0-core/restore-test/` (test de restauration, rapport `TPL-CORE-RESTORE-TEST`, RPO/RTO) et `src/m0-core/archive-readability/` (REQ-M0-046) ; scripts `infra/backup/*.sh`.

## Non publié — INT-FINAL : M6 dans `WORKER_MODULES`

- `modules/m6.ts` : repli (5 min), rapprochement de la veille (dès 06 h HE), veille des versions
  REP (chaque lundi HE, aucune lecture réseau : tâche de vérification manuelle) par
  `POST /api/v1/m6/jobs/:job/run` (`M6JobsClient`, compte `svc_m6_submissions`) ; non démarré sans
  `M6_INTERNAL_API_URL` et `M6_WORKER_SERVICE_TOKEN`. La file d'envoi reste dans l'API.

## Non publié — M8-05 (lecture des API d'agrégats)

- `src/m8/pull/` : client HTTP des API d'agrégats (contrats stricts, refus de toute dimension
  interdite), conversion en faits sans PII, journal `m8_aggregate_pull` (en ajout seulement),
  stockage des faits par lecture, `PullService.runAll` reproductible et tolérant (non servi,
  échec), file BullMQ `m8-pull` (`m8.pull.cron`, défaut 02 h 00 HE).
- Écart : le contrat de M1 n'expose ni doublon confirmé ni source « littérature » ; `duplicate` est
  toujours faux (exclusion par `nullified`) et `sourceType` est celui de M1.

## Non publié — M6 (M6-20, M6-21, M6-27)

- `src/m6/scheduler.ts` : ordonnanceur léger des tâches périodiques de M6 (ports étroits vers
  l'API, sans Redis) ; `fallback/` (passe de repli, 5 min), `reconcile/` (rapprochement dès 06 h HE,
  idempotent par période) et `watch/` (veille REP chaque lundi HE : aucune lecture sans flag
  `m6.rep_watch.fetch_enabled` ni adresse configurée, alerte sur changement, tâche manuelle sur
  échec ; `parseRepVersions` à confirmer, QO M6).
- Non branché dans `WORKER_MODULES` : l'accès à l'API de M6 (compte de service) reste à fournir
  par l'orchestrateur ; voir le rapport de la mission M6 fin.

## Non publié — M7 (M7-20, M7-26, M7-30)

- `src/m7/jobs.ts` : file BullMQ `m7-jobs` (une tâche répétée par travail) et `InlineM7Jobs` ;
  travaux `m7.reviews.daily` (formations échues, CAPA à échéance prochaine),
  `m7.offline_kit.daily` (trousse hors ligne) et `m7.guidance_watch.monthly` (veille des
  lignes directrices : texte normalisé, empreinte, alerte sur changement, tâche manuelle sur
  échec). **À brancher dans `worker.ts`** (aucun registre des modules du travailleur).

## Non publié — M2 suite (2026-11-29)

- `modules/m2.ts` (`m2WorkerModule`, une ligne dans `WORKER_MODULES`) : `M2AsrQueue` dont le
  processeur est `AsrScheduler.tick` de l'API (appel `POST /api/v1/m2/jobs/asr_tick/run`, compte
  de service), et files répétées `m2-detection`, `m2-foreign-watch`, `m2-rmp-commitments`
  (`M2RepeatQueue`, `m2/api-jobs.ts`). Configuration : `M2_INTERNAL_API_URL`,
  `M2_WORKER_SERVICE_TOKEN` (absents : non démarré), `M2_JOBS_EVERY_MS`.

## Non publié — [M4-24] Module M4 du travailleur

- `src/modules/m4.ts` (`m4WorkerModule`, une ligne dans `WORKER_MODULES`) : file BullMQ
  `<préfixe>-m4-jobs` avec les relances des destinataires (chaque heure), la prévision des
  pénuries (06 h 30 HE), le rapport mensuel RSD (07 h 00 HE) et, si `M4_IMPORT_INBOX_DIR` est
  défini, la relève des imports (15 min). Non monté sans `M4_API_BASE_URL` et `M4_WORKER_TOKEN`.
- `src/m4/http-ports.ts` : ports HTTP vers `/api/v1/m4/jobs/...` (compte de service,
  `m4.job.run`) et dépôt multipart sur `POST /api/v1/m4/imports` ; `DirectoryImportInbox`,
  doublure locale du serveur SFTP (aucun adaptateur SFTP réel).

## Non publié — INT-D2 (2026-11-29)

- Relais unique de l'outbox routé par module consommateur ; le travailleur ne consomme que la file
  de M0 (décision 2026-11-29b).

## Non publié — M0-59c (2026-11-29)

- Manifeste M0 du travailleur en `contractsVersion: '^0.3.0'`.

## Non publié — INT-D1

- Audit réel : `runWorker` construit `PostgresAuditService` (`m0-core/audit`, `createWorkerAudit`)
  à partir de l'environnement (KEK locales `PII_LOCAL_KEKS`, stockage `STORAGE_DRIVER`) sur le bus
  du travailleur, à la place d'`UnavailableAuditService` (gardé en production, en attendant le
  coffre de clés, et quand la configuration manque). Types audités : `m0:deadline`
  (`DEADLINE_ENTITY_TYPES`) et `m0:stored_file` (ancrages WORM).
- `AuditJobsRunner` : tâches `AUDIT_JOBS` de `@biovigil/audit` (`audit-chain-anchor` chaque heure,
  `audit-chain-verify` à 02:00 HE) dans la file `biovigil-audit` (cron `America/Toronto`).
- La file des rendus PDF/A reste dans l'API (`InProcessRenditionQueue`) : la déplacer exige le
  dépôt documentaire et le moteur dans le travailleur et une file partagée.

## 0.2.0 — M0-47 Notifications (2026-11-29)

- `src/m0-core/notifications` : service de notifications, pont des rappels et escalades d'échéances (notifications internes créées dans la transaction du rappel), envoi des courriels en file (chaque minute) et résumé quotidien (08:00 HE) ; adaptateur courriel désactivé par défaut (QO-52). Gabarits de M0 déclarés dans le manifeste M0 du travailleur. Variable facultative `WEB_BASE_URL` (lien des courriels).

## 0.1.0 — M0-45 Travailleur : outbox et échéances (2026-11-29)

- Paquet créé : `src/main.ts` (configuration `@biovigil/config`, `DATABASE_URL`, `REDIS_URL`, arrêt propre sur `SIGTERM`/`SIGINT`), `src/worker.ts` (assemblage), `src/m0-core/outbox` (`createEventsRuntime` : relais de l'outbox et répartiteur), `src/m0-core/deadlines` (cycle BullMQ chaque minute : manquements, rappels, escalades), manifeste M0 vu par le travailleur.
- `UnavailableAuditService` tant que `@biovigil/audit` (M0-17) n'est pas branché : aucune écriture sans audit.
- Test de démarrage et d'arrêt contre PostgreSQL et Redis.
