# Demande de contrat — endpoints de tâches et de référentiels hors catalogue M0

- **Date** : 2026-11-28 (rédigée le 2026-11-29)
- **Demandeur** : M0 (lots M0-42 et M0-46)
- **Contrat visé** : `@biovigil/contracts` (mineure, ajout seulement) ; câblage de `apps/api`

## 1. Tâches (M0-46)

### Besoin

La page d'accueil exige une file « À faire aujourd'hui » triée par échéance
(`docs/PROMPT_demarrage.md` §2 ; écran E2) et les modules ou l'UI E3 doivent pouvoir créer une
tâche manuelle. Le catalogue `m0Api.M0_ROUTES` (M0 §7.2) n'a ni `GET /tasks/today` ni
`POST /tasks`.

### Proposition

Déplacer dans `packages/contracts/src/api/m0` (schémas et routes) ce que M0-46 a placé
provisoirement dans `@biovigil/tasks` (`src/api.ts`) :

- `GET /api/v1/m0/tasks/today` (session) : requête `todayTasksQuerySchema`
  (`tasksQuerySchema` sans `status`), réponse `todayTasksResponseSchema`
  `{ date, endOfDay, overdueCount, page: Page<TaskView> }` ;
- `POST /api/v1/m0/tasks` (`core.task.assign`) : corps `createTaskInputSchema`, réponse
  `TaskView` (201), événement `core.task.assigned`.

Ajouter aussi `tasks: 'biovigil:TaskService'` à `CORE_SERVICE_TOKENS` (demande
`2026-11-28-m0-jetons-injection`) ; `apps/api` utilise ce jeton.

### Câblage

`apps/api/src/main.ts` (hors lot) : monter `TasksModule.forRoot()` (`imports`) quand l'audit et le
bus réels seront assemblés, et passer `TASK_ROUTES` dans `ApiModuleRegistration.routes` pour
l'OpenAPI.

### Modules impactés

M0 (UI E2/E3, lot M0-48/M0-49), tous les modules qui créent des tâches.

## 2. Référentiels (M0-42)

### Besoin

Les exigences de M0-42 (suppression logique, changement de statut du DIN à la demande de M5 ou M4,
désignations datées, ententes des partenaires, approbation des jours fériés, fin d'une
autorisation de communication hors Québec) n'ont pas d'endpoint au catalogue M0 §7.2.

### Proposition

M0-42 a publié, dans son périmètre (`packages/contracts/src/api/m0/referentials/**`, exposé par
`m0Api.referentials` grâce à une ligne ajoutée à `src/api/m0/index.ts`), les schémas et
`M0_REFERENTIAL_ROUTES` (10 endpoints, changeset `m0-42-referentiels-api`). Reste à décider par
M0 :

1. concaténer `M0_REFERENTIAL_ROUTES` (et les routes de tâches du §1) à `M0_ROUTES` pour
   l'OpenAPI et les gestionnaires MSW de `@biovigil/testing` ;
2. ajouter les endpoints au tableau de M0 §7.2 ;
3. `ReferentialService` : compléter le contrat avec `get`, `list`, `softDelete`,
   `changeDinStatus`, `addDesignation`, `endDesignation`, `addAgreement` (implémentés par
   `PrismaReferentialService`) pour que M4 et M5 les appellent dans le même processus.

### Câblage

`apps/api/src/main.ts` (hors lot) : monter `ReferentialsModule.forRoot()` et passer
`REFERENTIAL_ROUTES` dans `ApiModuleRegistration.routes` ; déclarer
`REFERENTIAL_ENTITY_TYPES` et `TASK_ENTITY_TYPES` dans le manifeste de M0.

### Modules impactés

M4, M5 (statut du DIN, désignations RSD), M1, M2, M3 (lecture), M0-43 (UI E13), M0-28
(`TransferGuard`), M0-45 et M0-50 (jours fériés, demandes de changement).
