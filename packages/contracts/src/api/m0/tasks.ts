/**
 * Endpoints de tâches ajoutés par M0-46 au catalogue de M0 §7.2 (`GET /tasks/today`,
 * `POST /tasks`), déplacés depuis `@biovigil/tasks` (demande de contrat
 * `2026-11-28-m0-taches-referentiels-api`, §1). Les endpoints déjà au catalogue (`/tasks/my`,
 * `/tasks/overdue`, `/tasks/{id}`, actions) restent dans `M0_ROUTES` (inchangé).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, pageSchema } from '../../common.js';
import { createTaskInputSchema, taskViewSchema } from '../../tasks.js';
import { apiBasePath, type ApiRouteDef } from '../route.js';
import { tasksQuerySchema } from './schemas.js';

/** Corps de `POST /tasks` (tâche créée à la main ; permission `core.task.assign`). */
export const createTaskBodySchema = createTaskInputSchema;

/** Chaîne de requête de `GET /tasks/today`. */
export const todayTasksQuerySchema = tasksQuerySchema.omit({ status: true });

/** Réponse de `GET /tasks/today` : tâches actives échues au plus tard ce soir (HE), en retard d'abord. */
export const todayTasksResponseSchema = z
  .object({
    /** Date locale (America/Toronto). */
    date: isoDateSchema,
    /** Fin de la journée locale (23:59:59 HE), en UTC. */
    endOfDay: isoInstantSchema,
    /** Nombre de tâches déjà en retard parmi les éléments. */
    overdueCount: z.number().int().nonnegative(),
    page: pageSchema(taskViewSchema),
  })
  .strict();
/** Réponse de `GET /tasks/today`. */
export type TodayTasksResponse = z.infer<typeof todayTasksResponseSchema>;

const BASE = apiBasePath('m0');

/** Endpoints de tâches ajoutés par M0-46 (OpenAPI). */
export const M0_TASK_EXTRA_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/tasks/today`,
    operationId: 'todayTasks',
    summary: "À faire aujourd'hui : mes tâches et celles de mes rôles, triées par échéance",
    access: 'session',
    request: { query: todayTasksQuerySchema },
    responses: [{ status: 200, description: 'Succès', schema: todayTasksResponseSchema }],
    tags: ['tasks'],
  },
  {
    module: 'm0',
    method: 'post',
    path: `${BASE}/tasks`,
    operationId: 'createTask',
    summary: 'Créer une tâche (personne ou file de rôle, échéance liée facultative)',
    access: 'core.task.assign',
    request: { body: createTaskBodySchema },
    responses: [{ status: 201, description: 'Créée', schema: taskViewSchema }],
    events: ['core.task.assigned'],
    tags: ['tasks'],
  },
];
