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
