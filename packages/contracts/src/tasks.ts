/**
 * Tâches assignées, files par rôle et double vérification (M0 §7.1.8 ; implémentation
 * `packages/tasks`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoInstantSchema,
  moduleCodeSchema,
  uuidSchema,
  type EntityRef,
  type IsoInstant,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';
import {
  taskPrioritySchema,
  taskStatusSchema,
  type TaskPriority,
  type TaskStatus,
} from './enums.js';

/** Type de tâche déclaré par un module (ex. `m1.case.triage`). */
export interface TaskTypeDef {
  code: string;
  module: ModuleCode;
  titleKey: string;
  defaultRole?: string;
  requiresOutcome: boolean;
}

/** Schéma d'un {@link TaskTypeDef}. */
export const taskTypeDefSchema = z
  .object({
    code: z.string().regex(/^(core|m[1-7])\.[a-z0-9_.]+$/),
    module: moduleCodeSchema,
    titleKey: z.string().min(1),
    defaultRole: z.string().optional(),
    requiresOutcome: z.boolean(),
  })
  .strict();

/** Paramètres du titre d'une tâche : jamais de PII. */
export const taskTitleParamsSchema = z.record(
  z.string(),
  z.union([z.string().max(200), z.number()]),
);

/** Entrée de `TaskService.create`. */
export interface CreateTaskInput {
  type: string;
  entity: EntityRef;
  /** Sans PII. */
  titleParams?: Record<string, string | number>;
  assigneeUserId?: UUID;
  assigneeRole?: string;
  dueAt?: IsoInstant;
  deadlineId?: UUID;
  priority?: TaskPriority;
}

/** Schéma d'un {@link CreateTaskInput}. */
export const createTaskInputSchema = z
  .object({
    type: z.string().min(1),
    entity: entityRefSchema,
    titleParams: taskTitleParamsSchema.optional(),
    assigneeUserId: uuidSchema.optional(),
    assigneeRole: z.string().optional(),
    dueAt: isoInstantSchema.optional(),
    deadlineId: uuidSchema.optional(),
    priority: taskPrioritySchema.optional(),
  })
  .strict();

/** Vue d'une tâche. */
export interface TaskView {
  id: UUID;
  number: string;
  type: string;
  module: ModuleCode;
  title: string;
  entity: EntityRef;
  assigneeUserId?: UUID;
  assigneeRole?: string;
  dueAt?: IsoInstant;
  status: TaskStatus;
  priority: string;
  deadline?: { id: UUID; dueAt: IsoInstant; status: string };
}

/** Schéma d'une {@link TaskView}. */
export const taskViewSchema = z
  .object({
    id: uuidSchema,
    number: z.string(),
    type: z.string(),
    module: moduleCodeSchema,
    title: z.string(),
    entity: entityRefSchema,
    assigneeUserId: uuidSchema.optional(),
    assigneeRole: z.string().optional(),
    dueAt: isoInstantSchema.optional(),
    status: taskStatusSchema,
    priority: z.string(),
    deadline: z
      .object({ id: uuidSchema, dueAt: isoInstantSchema, status: z.string() })
      .strict()
      .optional(),
  })
  .strict();

/** Service de tâches. */
export interface TaskService {
  create(ctx: RequestContext & { tx?: TxClient }, input: CreateTaskInput): Promise<TaskView>;
  assign(
    ctx: RequestContext,
    id: UUID,
    to: { userId?: UUID; role?: string },
    reason?: string,
  ): Promise<TaskView>;
  claim(ctx: RequestContext, id: UUID): Promise<TaskView>;
  block(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView>;
  complete(ctx: RequestContext & { tx?: TxClient }, id: UUID, outcome?: string): Promise<TaskView>;
  cancel(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView>;
  myQueue(
    ctx: RequestContext,
    filter?: { includeRoleQueues?: boolean; status?: TaskStatus[] },
    page?: PageRequest,
  ): Promise<Page<TaskView>>;
  overdue(ctx: RequestContext, filter?: { module?: ModuleCode }): Promise<TaskView[]>;
  /** Double vérification (REQ-M0-035) : crée une tâche de vérification par une seconde personne. */
  requestSecondPersonCheck(
    ctx: RequestContext,
    input: { entity: EntityRef; fieldPath: string; valueHash: string },
  ): Promise<TaskView>;
}
