# Changelog — @biovigil/tasks

Versionnement sémantique ; propriété de M0.

## 0.1.0 — M0-46 Service de tâches (2026-11-29)

### INT-D1

- Schémas et routes ajoutés (`GET /tasks/today`, `POST /tasks`) publiés dans
  `@biovigil/contracts` (`m0Api.M0_TASK_EXTRA_ROUTES`) ; `src/api.ts` les réexporte (mêmes noms).

- `PrismaTaskService` (contrat `TaskService`, M0 §7.1.8) sur la table `tasks` : numéro lisible
  `BIO-TSK-AAAA-NNNNNN` (`biovigil_number('TSK')`, transactionnel), titre = clé i18n + paramètres
  sans PII.
- Machine à états du §3.3 : `claim` (file de la personne ou de son rôle, `open` seulement),
  `assign` (`core.task.assign` ; personne active ou rôle connu), `block` (motif), `complete`
  (résultat obligatoire si la tâche est liée à une échéance ou si son type l'exige), `cancel`
  (motif ; créateur ou `core.task.assign`). Mise à jour conditionnelle : une écriture concurrente
  échoue en `CONFLICT`.
- Files par rôle : une tâche sans personne et avec `assigneeRole` est visible des titulaires du
  rôle ; les rôles effectifs sont fournis par `rolesOf` (lus en base dans l'API).
- Double vérification (REQ-M0-035) : `requestSecondPersonCheck` crée une tâche
  `core.second_person_check` (priorité haute, chemin du champ et empreinte SHA-256 seulement) que
  l'auteur de la saisie ne voit pas et ne peut ni prendre, ni recevoir, ni terminer ; la fin écrit
  un audit `verify_second_person` (saisi par, vérifié par, empreinte).
- Lien avec une échéance : échéance existante et `open`/`missed` ; date de la tâche par défaut =
  date de l'échéance, jamais après elle ; la vue porte `deadline {id, dueAt, status}`.
- Lecture : `myQueue` (triée par échéance, priorité, création ; pagination par décalage),
  `overdue`/`overduePage` (tableau des retards : tout pour `core.task.assign`, sa file sinon),
  `today` (« À faire aujourd'hui » : tâches actives échues au plus tard à 23:59:59 HE, retards
  compris, avec le nombre de retards).
- Chaque écriture est auditée dans sa transaction (`audit.record`) ; `core.task.assigned`
  (création avec assigné, `assign`, `claim`) et `core.task.completed` partent par l'outbox dans
  la même transaction ; `ctx.tx` fourni = écriture dans la transaction de l'appelant.
- `TaskTypeRegistry` et `CORE_TASK_TYPES` (mêmes codes que le simulacre de `@biovigil/testing`) ;
  type `core.*` inconnu refusé, mode strict si les types des modules sont fournis.
- `TASK_ENTITY_TYPES` (`m0:task`) à déclarer dans le manifeste de M0.
- `TASK_EXTRA_ROUTES`, `createTaskBodySchema`, `todayTasksQuerySchema`,
  `todayTasksResponseSchema` : endpoints `GET /tasks/today` et `POST /tasks`, absents du
  catalogue M0 (demande de contrat `2026-11-28-m0-taches-referentiels-api`).
- Tests contre PostgreSQL (bases jetables `biovigil_m046_*`) avec l'audit chaîné et l'outbox réels.
