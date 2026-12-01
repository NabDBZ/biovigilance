/**
 * Client typé des écrans de travail de M0 (lot M0-48) : file de tâches (E3), échéances (E4),
 * notifications et préférences (E19), accueil (E2). Construit sur les schémas Zod de
 * `@biovigil/contracts` et sur la fonction `request` du client documentaire (même URL de base,
 * même témoin de session, mêmes erreurs typées).
 */
import {
  deadlineComputationResultSchema,
  deadlineRuleDefSchema,
  deadlineViewSchema,
  m0Api,
  pageSchema,
  taskViewSchema,
  type ModuleCode,
  type TaskStatus,
} from '@biovigil/contracts';
import { z } from 'zod';
import { parseInput, request } from '../../documents/_lib/api-client';

export type TaskView = z.infer<typeof taskViewSchema>;
export type TodayTasks = z.infer<typeof m0Api.todayTasksResponseSchema>;
export type DeadlineView = z.infer<typeof deadlineViewSchema>;
export type DeadlineRule = z.infer<typeof deadlineRuleDefSchema>;
export type DeadlinePreview = z.infer<typeof deadlineComputationResultSchema>;
export type InboxItem = z.infer<typeof m0Api.inboxItemSchema>;
export type NotificationPreference = z.infer<typeof m0Api.notificationPreferenceSchema>;

/** Actions sur une tâche (catalogue `POST /tasks/{id}/{action}`). */
export type TaskAction = 'claim' | 'block' | 'complete' | 'cancel';

const taskPage = pageSchema(taskViewSchema);

/** Filtres de la file de travail. */
export interface TaskFilter {
  includeRoleQueues?: boolean;
  status?: readonly TaskStatus[];
  module?: ModuleCode;
}

export type QaIndicators = z.infer<typeof m0Api.qaIndicatorsSchema>;

export const workApi = {
  qaIndicators: async () => request('GET', '/qa-indicators', { schema: m0Api.qaIndicatorsSchema }),

  today: async () =>
    request('GET', '/tasks/today', {
      query: { includeRoleQueues: 'true', limit: 100 },
      schema: m0Api.todayTasksResponseSchema,
    }),

  myTasks: async (filter: TaskFilter = {}) =>
    request('GET', '/tasks/my', {
      query: {
        includeRoleQueues:
          filter.includeRoleQueues === undefined ? undefined : String(filter.includeRoleQueues),
        status: filter.status,
        module: filter.module,
        limit: 100,
      },
      schema: taskPage,
    }),

  overdueTasks: async (module?: ModuleCode) =>
    request('GET', '/tasks/overdue', { query: { module, limit: 100 }, schema: taskPage }),

  taskAction: async (id: string, action: TaskAction, body: { reason?: string; outcome?: string }) =>
    request('POST', `/tasks/${encodeURIComponent(id)}/${action}`, {
      body: parseInput(m0Api.taskActionBodySchema, body),
      schema: taskViewSchema,
    }),

  deadlines: async (filter: { status?: readonly string[]; module?: ModuleCode } = {}) =>
    request('GET', '/deadlines', {
      query: { status: filter.status, module: filter.module, limit: 100 },
      schema: pageSchema(deadlineViewSchema),
    }),

  deadlineRules: async () =>
    request('GET', '/deadline-rules', { schema: z.array(deadlineRuleDefSchema) }),

  previewDeadline: async (rule: string, day0: string) =>
    request('POST', '/deadline-rules/preview', {
      body: parseInput(m0Api.deadlinePreviewBodySchema, { rule, day0 }),
      schema: deadlineComputationResultSchema,
    }),

  inbox: async () =>
    request('GET', '/notifications', {
      query: { limit: 100 },
      schema: pageSchema(m0Api.inboxItemSchema),
    }),

  markRead: async (ids: readonly string[]) =>
    request('POST', '/notifications/read', {
      body: parseInput(m0Api.notificationsReadBodySchema, { ids: [...ids] }),
      schema: z.unknown(),
    }),

  preferences: async () =>
    request('GET', '/notification-preferences', {
      schema: m0Api.notificationPreferencesSchema,
    }),

  savePreferences: async (items: readonly NotificationPreference[]) =>
    request('PUT', '/notification-preferences', {
      body: parseInput(m0Api.notificationPreferencesSchema, { items: [...items] }),
      schema: m0Api.notificationPreferencesSchema,
    }),

  dashboard: async () => request('GET', '/dashboard', { schema: m0Api.dashboardResponseSchema }),
};
