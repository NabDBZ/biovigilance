/**
 * Schémas et catalogue des endpoints de tâches **ajoutés** par M0-46 (`GET /tasks/today`,
 * `POST /tasks`) : publiés dans `@biovigil/contracts` (`m0Api`, demande de contrat
 * `2026-11-28-m0-taches-referentiels-api`) et réexportés ici pour compatibilité.
 *
 * @packageDocumentation
 */
import { m0Api } from '@biovigil/contracts';

/** Corps de `POST /tasks` (tâche créée à la main ; permission `core.task.assign`). */
export const createTaskBodySchema = m0Api.createTaskBodySchema;

/** Chaîne de requête de `GET /tasks/today`. */
export const todayTasksQuerySchema = m0Api.todayTasksQuerySchema;

/** Réponse de `GET /tasks/today`. */
export const todayTasksResponseSchema = m0Api.todayTasksResponseSchema;
/** Réponse de `GET /tasks/today`. */
export type TodayTasksResponse = m0Api.TodayTasksResponse;

/** Endpoints de tâches ajoutés par M0-46 (OpenAPI). */
export const TASK_EXTRA_ROUTES = m0Api.M0_TASK_EXTRA_ROUTES;
