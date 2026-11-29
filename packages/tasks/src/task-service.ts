/**
 * `PrismaTaskService` : implémentation PostgreSQL de `TaskService` (M0 §3.3, §7.1.8 ; lot M0-46).
 *
 * - Machine à états (§3.3) : `open` → `in_progress` (`claim`/`assign` à une personne) →
 *   `blocked` (motif) ; `complete` depuis tout état actif (résultat obligatoire si la tâche est
 *   liée à une échéance ou si son type l'exige) ; `cancel` (motif, créateur ou `core.task.assign`).
 * - Files par rôle : une tâche sans personne assignée et avec `assigneeRole` est visible de tous les
 *   titulaires du rôle (rôles RBAC effectifs, lus en base par `rolesOf`).
 * - Double vérification (REQ-M0-035) : `requestSecondPersonCheck` crée une tâche que l'auteur de
 *   la saisie (créateur) ne voit pas, ne peut ni prendre, ni recevoir, ni terminer.
 * - Lien avec une échéance (`deadlineId`) : l'échéance doit exister et être ouverte ou manquée ; la
 *   date de la tâche ne peut pas dépasser celle de l'échéance (valeur prudente).
 * - Chaque écriture est auditée dans sa transaction (`audit.record`) ; `core.task.assigned` et
 *   `core.task.completed` partent par l'outbox dans la même transaction.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient, Task } from '@prisma/client';
import {
  BiovigilError,
  MAX_PAGE_LIMIT,
  coreTaskAssigned,
  coreTaskCompleted,
  createTaskInputSchema,
  entityRefSchema,
  reasonSchema,
  roleCodeSchema,
  sha256HexSchema,
  uuidSchema,
  type AuditService,
  type AuthzService,
  type CreateTaskInput,
  type EntityRef,
  type EventBus,
  type JsonValue,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TaskService,
  type TaskStatus,
  type TaskTypeDef,
  type TaskView,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { endOfTorontoDay, formatInstant, torontoDateOf } from '@biovigil/deadlines';
import {
  SECOND_PERSON_CHECK_TASK_TYPE,
  TASK_ENTITY_TYPE,
  TaskTypeRegistry,
  moduleOfTaskType,
} from './task-types.js';

/** États actifs d'une tâche. */
export const ACTIVE_TASK_STATUSES: readonly TaskStatus[] = ['open', 'in_progress', 'blocked'];

/** Taille de page par défaut. */
export const DEFAULT_TASK_PAGE_LIMIT = 50;

/** Longueur maximale d'un résultat (`taskActionBodySchema.outcome`). */
export const MAX_OUTCOME_LENGTH = 200;

/** Chemin d'un champ vérifié (aucune valeur, seulement le chemin). */
const FIELD_PATH = /^[A-Za-z0-9_.[\]$-]{1,200}$/;

/** Dépendances du service. */
export interface PrismaTaskServiceDeps {
  db: PrismaClient;
  audit: Pick<AuditService, 'record'>;
  events: Pick<EventBus, 'publish'>;
  authz: Pick<AuthzService, 'can' | 'assert'>;
  /** Rôles RBAC effectifs de l'acteur (base) ; défaut : `ctx.actor.roles`. */
  rolesOf?: (ctx: RequestContext) => Promise<readonly string[]>;
  /** Types déclarés par les modules (mode strict si fourni). */
  taskTypes?: readonly TaskTypeDef[];
  now?: () => Date;
}

/** Entrée de la double vérification. */
export interface SecondPersonCheckInput {
  entity: EntityRef;
  fieldPath: string;
  valueHash: string;
  /** File du vérificateur ; défaut : premier rôle métier de l'auteur, sinon `qa`. */
  assigneeRole?: string;
  dueAt?: string;
}

/** Résultat de « À faire aujourd'hui ». */
export interface TodayTasks {
  date: string;
  endOfDay: string;
  overdueCount: number;
  page: Page<TaskView>;
}

type Tx = Prisma.TransactionClient;

const ROLES_WITHOUT_QUEUE = new Set(['employee', 'admin_system']);

function fail(
  code: ConstructorParameters<typeof BiovigilError>[0],
  key: string,
  params?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, key, params);
}

function parseCursor(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  if (!/^\d{1,9}$/.test(cursor)) fail('VALIDATION', 'errors.page.cursor');
  return Number(cursor);
}

function pageLimit(page: PageRequest | undefined): number {
  const limit = page?.limit ?? DEFAULT_TASK_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    fail('VALIDATION', 'errors.page.limit');
  }
  return limit;
}

function isoDate(epochMs: number): string {
  const d = torontoDateOf(epochMs);
  return `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

function assertRole(role: string): void {
  if (!roleCodeSchema.safeParse(role).success) {
    fail('VALIDATION', 'errors.tasks.unknown_role', { role });
  }
}

/** Service de tâches sur PostgreSQL. */
export class PrismaTaskService implements TaskService {
  readonly types: TaskTypeRegistry;
  private readonly db: PrismaClient;
  private readonly now: () => Date;

  constructor(private readonly deps: PrismaTaskServiceDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => new Date());
    this.types = new TaskTypeRegistry(deps.taskTypes);
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  private async rolesOf(ctx: RequestContext): Promise<string[]> {
    const roles = this.deps.rolesOf ? await this.deps.rolesOf(ctx) : ctx.actor.roles;
    return [...new Set(roles)];
  }

  private async views(rows: Task[]): Promise<TaskView[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.deadlineId ? [r.deadlineId] : [])))];
    const deadlines =
      ids.length === 0
        ? []
        : await this.db.deadline.findMany({
            where: { id: { in: ids } },
            select: { id: true, dueAt: true, status: true },
          });
    const byId = new Map(deadlines.map((d) => [d.id, d]));
    return rows.map((r) => {
      const d = r.deadlineId ? byId.get(r.deadlineId) : undefined;
      return {
        id: r.id as UUID,
        number: r.number,
        type: r.type,
        module: r.module as ModuleCode,
        title: r.title,
        entity: {
          module: r.entityModule as ModuleCode,
          type: r.entityType,
          id: r.entityId as UUID,
        },
        ...(r.assigneeId ? { assigneeUserId: r.assigneeId as UUID } : {}),
        ...(r.assigneeRole ? { assigneeRole: r.assigneeRole } : {}),
        ...(r.dueAt ? { dueAt: r.dueAt.toISOString() } : {}),
        status: r.status as TaskStatus,
        priority: r.priority,
        ...(d
          ? { deadline: { id: d.id as UUID, dueAt: d.dueAt.toISOString(), status: d.status } }
          : {}),
      };
    });
  }

  private async view(row: Task): Promise<TaskView> {
    const [v] = await this.views([row]);
    return v as TaskView;
  }

  /** Personne exclue d'une tâche (double vérification : l'auteur de la saisie). */
  private excluded(row: Task): string | undefined {
    return row.type === SECOND_PERSON_CHECK_TASK_TYPE ? row.createdBy : undefined;
  }

  private inQueue(row: Task, userId: string, roles: readonly string[], withRoles = true): boolean {
    if (this.excluded(row) === userId) return false;
    if (row.assigneeId === userId) return true;
    return withRoles && !row.assigneeId && !!row.assigneeRole && roles.includes(row.assigneeRole);
  }

  /** Filtre SQL de « ma file » (personne, puis files de mes rôles). */
  private queueWhere(
    userId: string,
    roles: readonly string[],
    withRoles: boolean,
  ): Prisma.TaskWhereInput {
    const or: Prisma.TaskWhereInput[] = [{ assigneeId: userId }];
    if (withRoles && roles.length > 0) {
      or.push({ assigneeId: null, assigneeRole: { in: [...roles] } });
    }
    return {
      OR: or,
      NOT: { type: SECOND_PERSON_CHECK_TASK_TYPE, createdBy: userId },
    };
  }

  private async require(id: string, db: Tx | PrismaClient = this.db): Promise<Task> {
    if (!uuidSchema.safeParse(id).success) fail('VALIDATION', 'errors.tasks.bad_id');
    const row = await db.task.findUnique({ where: { id } });
    if (!row) fail('NOT_FOUND', 'errors.tasks.not_found', { taskId: id });
    return row;
  }

  private async canAssign(ctx: RequestContext, row?: Task): Promise<boolean> {
    return this.deps.authz.can(ctx, 'core.task.assign', {
      ...(row ? { entity: this.ref(row.id) } : {}),
      attributes: { module: row?.module ?? 'm0' },
    });
  }

  /** Consulte une tâche (assigné, file de rôle, créateur, ou `core.task.assign`). */
  async get(ctx: RequestContext, id: string): Promise<TaskView> {
    const row = await this.require(id);
    const roles = await this.rolesOf(ctx);
    const visible =
      this.inQueue(row, ctx.actor.id, roles) ||
      (row.createdBy === ctx.actor.id && this.excluded(row) === undefined) ||
      (await this.canAssign(ctx, row));
    if (!visible) fail('FORBIDDEN', 'errors.tasks.not_visible');
    return this.view(row);
  }

  async myQueue(
    ctx: RequestContext,
    filter: { includeRoleQueues?: boolean; status?: TaskStatus[]; module?: ModuleCode } = {},
    page: PageRequest = {},
  ): Promise<Page<TaskView>> {
    const roles = await this.rolesOf(ctx);
    const where: Prisma.TaskWhereInput = {
      ...this.queueWhere(ctx.actor.id, roles, filter.includeRoleQueues ?? true),
      status: { in: [...(filter.status ?? ACTIVE_TASK_STATUSES)] },
      ...(filter.module ? { module: filter.module } : {}),
    };
    return this.page(where, page);
  }

  private async page(where: Prisma.TaskWhereInput, page: PageRequest): Promise<Page<TaskView>> {
    const skip = parseCursor(page.cursor);
    const take = pageLimit(page);
    const [rows, total] = await Promise.all([
      this.db.task.findMany({
        where,
        orderBy: [
          { dueAt: { sort: 'asc', nulls: 'last' } },
          { priority: 'desc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        skip,
        take,
      }),
      this.db.task.count({ where }),
    ]);
    const items = await this.views(rows);
    return {
      items,
      total,
      ...(skip + rows.length < total ? { nextCursor: String(skip + rows.length) } : {}),
    };
  }

  /**
   * Tableau des retards : tâches actives dont l'échéance est passée. Un titulaire de
   * `core.task.assign` voit toutes les tâches en retard ; les autres, celles de leur file.
   */
  async overdue(ctx: RequestContext, filter: { module?: ModuleCode } = {}): Promise<TaskView[]> {
    const page = await this.overduePage(ctx, filter, { limit: MAX_PAGE_LIMIT });
    return page.items;
  }

  /** Tableau des retards, paginé. */
  async overduePage(
    ctx: RequestContext,
    filter: { module?: ModuleCode } = {},
    page: PageRequest = {},
  ): Promise<Page<TaskView>> {
    const all = await this.canAssign(ctx);
    const roles = await this.rolesOf(ctx);
    return this.page(
      {
        ...(all ? {} : this.queueWhere(ctx.actor.id, roles, true)),
        status: { in: [...ACTIVE_TASK_STATUSES] },
        dueAt: { lt: this.now() },
        ...(filter.module ? { module: filter.module } : {}),
      },
      page,
    );
  }

  /**
   * « À faire aujourd'hui » (page d'accueil, `PROMPT_demarrage.md` §2) : tâches actives de ma
   * file (et de mes rôles) échues au plus tard ce soir à 23:59:59 HE, retards compris, triées par
   * échéance puis priorité.
   */
  async today(
    ctx: RequestContext,
    filter: { includeRoleQueues?: boolean; module?: ModuleCode } = {},
    page: PageRequest = {},
  ): Promise<TodayTasks> {
    const now = this.now();
    const end = new Date(endOfTorontoDay(torontoDateOf(now.getTime())));
    const roles = await this.rolesOf(ctx);
    const base: Prisma.TaskWhereInput = {
      ...this.queueWhere(ctx.actor.id, roles, filter.includeRoleQueues ?? true),
      status: { in: [...ACTIVE_TASK_STATUSES] },
      ...(filter.module ? { module: filter.module } : {}),
    };
    const [result, overdueCount] = await Promise.all([
      this.page({ ...base, dueAt: { lte: end } }, page),
      this.db.task.count({ where: { ...base, dueAt: { lt: now } } }),
    ]);
    return {
      date: isoDate(now.getTime()),
      endOfDay: formatInstant(end.getTime()),
      overdueCount,
      page: result,
    };
  }

  // ───────────────────────────── Écriture ─────────────────────────────

  private ref(id: string): EntityRef {
    return { module: 'm0', type: TASK_ENTITY_TYPE, id: id as UUID };
  }

  private async inTx<T>(
    ctx: RequestContext,
    fn: (tx: Tx, tctx: TxRequestContext) => Promise<T>,
  ): Promise<T> {
    if (ctx.tx) return fn(ctx.tx as unknown as Tx, ctx as TxRequestContext);
    return this.db.$transaction((tx) => fn(tx, { ...ctx, tx: tx as unknown as TxClient }));
  }

  private payload(v: TaskView) {
    return {
      taskId: v.id,
      type: v.type,
      entity: { ...v.entity },
      ...(v.assigneeUserId ? { assigneeUserId: v.assigneeUserId } : {}),
      ...(v.assigneeRole ? { assigneeRole: v.assigneeRole } : {}),
    };
  }

  private auditState(row: Task): Record<string, JsonValue> {
    return {
      status: row.status,
      ...(row.assigneeId ? { assigneeUserId: row.assigneeId } : {}),
      ...(row.assigneeRole ? { assigneeRole: row.assigneeRole } : {}),
      ...(row.blockedReason ? { blockedReason: row.blockedReason } : {}),
      ...(row.outcome ? { outcome: row.outcome } : {}),
    };
  }

  private async assertAssignableUser(tx: Tx, userId: string, row?: Task): Promise<void> {
    if (row && this.excluded(row) === userId) fail('FORBIDDEN', 'errors.tasks.second_person');
    const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user) fail('NOT_FOUND', 'errors.users.not_found');
    if (user.status !== 'active') fail('INVALID_STATE', 'errors.tasks.assignee_inactive');
  }

  /**
   * Transition conditionnelle : la mise à jour échoue (`CONFLICT`) si la tâche a changé depuis sa
   * lecture (écriture concurrente), puis audit `status_change` dans la même transaction.
   */
  private async transition(
    tctx: TxRequestContext,
    tx: Tx,
    row: Task,
    data: Prisma.TaskUpdateManyMutationInput,
    reason?: string,
  ): Promise<Task> {
    const res = await tx.task.updateMany({
      where: { id: row.id, status: row.status, assigneeId: row.assigneeId },
      data,
    });
    if (res.count !== 1) fail('CONFLICT', 'errors.tasks.concurrent_update', { taskId: row.id });
    const next = await tx.task.findUniqueOrThrow({ where: { id: row.id } });
    await this.deps.audit.record(tctx, {
      action: 'status_change',
      entity: this.ref(row.id),
      before: this.auditState(row),
      after: this.auditState(next),
      ...(reason ? { reason } : {}),
    });
    return next;
  }

  private requireState(row: Task, allowed: readonly TaskStatus[], to: TaskStatus): void {
    if (!allowed.includes(row.status as TaskStatus)) {
      fail('INVALID_STATE', 'errors.tasks.invalid_state', { status: row.status, to });
    }
  }

  async create(ctx: RequestContext, input: CreateTaskInput): Promise<TaskView> {
    const parsed = createTaskInputSchema.safeParse(input);
    if (!parsed.success) {
      fail('VALIDATION', 'errors.tasks.invalid', {
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
      });
    }
    return this.createRow(ctx, parsed.data);
  }

  private async createRow(
    ctx: RequestContext,
    input: CreateTaskInput,
    extra: { titleParams?: Record<string, string | number> } = {},
  ): Promise<TaskView> {
    const def = this.types.resolve(input.type);
    const role = input.assigneeRole ?? def?.defaultRole;
    if (role) assertRole(role);
    const titleKey = def?.titleKey ?? input.type;
    const params = { ...(input.titleParams ?? {}), ...(extra.titleParams ?? {}) };
    const shown = Object.entries(input.titleParams ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
    return this.inTx(ctx, async (tx, tctx) => {
      if (input.assigneeUserId) await this.assertAssignableUser(tx, input.assigneeUserId);
      let dueAt = input.dueAt ? new Date(input.dueAt) : undefined;
      if (input.deadlineId) {
        const deadline = await tx.deadline.findUnique({ where: { id: input.deadlineId } });
        if (!deadline) fail('NOT_FOUND', 'errors.deadlines.not_found');
        if (deadline.status !== 'open' && deadline.status !== 'missed') {
          fail('INVALID_STATE', 'errors.tasks.deadline_closed', { status: deadline.status });
        }
        // La tâche ne peut pas finir après l'échéance réglementaire qu'elle sert.
        if (dueAt && dueAt > deadline.dueAt) fail('VALIDATION', 'errors.tasks.due_after_deadline');
        dueAt ??= deadline.dueAt;
      }
      const [num] = await tx.$queryRaw<{ n: string }[]>`SELECT biovigil_number('TSK') AS n`;
      if (!num) throw new Error('numérotation indisponible');
      const row = await tx.task.create({
        data: {
          number: num.n,
          type: input.type,
          module: def?.module ?? moduleOfTaskType(input.type),
          title: shown ? `${titleKey} ${shown}` : titleKey,
          titleKey,
          ...(Object.keys(params).length > 0 ? { titleParams: params } : {}),
          assigneeId: input.assigneeUserId ?? null,
          assigneeRole: role ?? null,
          dueAt: dueAt ?? null,
          deadlineId: input.deadlineId ?? null,
          entityModule: input.entity.module,
          entityType: input.entity.type,
          entityId: input.entity.id,
          status: 'open',
          priority: input.priority ?? 'normal',
          createdBy: tctx.actor.id,
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: this.ref(row.id),
        after: {
          number: row.number,
          type: row.type,
          entity: { ...input.entity },
          priority: row.priority,
          ...this.auditState(row),
          ...(row.dueAt ? { dueAt: row.dueAt.toISOString() } : {}),
          ...(row.deadlineId ? { deadlineId: row.deadlineId } : {}),
        },
      });
      const view = await this.viewIn(tx, row);
      if (view.assigneeUserId || view.assigneeRole) {
        await this.deps.events.publish(tctx, coreTaskAssigned, this.payload(view));
      }
      return view;
    });
  }

  /** Vue lue dans la transaction (l'échéance liée y est visible). */
  private async viewIn(tx: Tx, row: Task): Promise<TaskView> {
    const v = await this.view(row);
    if (row.deadlineId && !v.deadline) {
      const d = await tx.deadline.findUnique({ where: { id: row.deadlineId } });
      if (d) v.deadline = { id: d.id as UUID, dueAt: d.dueAt.toISOString(), status: d.status };
    }
    return v;
  }

  async assign(
    ctx: RequestContext,
    id: UUID,
    to: { userId?: UUID; role?: string },
    reason?: string,
  ): Promise<TaskView> {
    if (!to.userId && !to.role) fail('VALIDATION', 'errors.tasks.assignee_required');
    if (to.role) assertRole(to.role);
    const why = reason?.trim() || undefined;
    return this.inTx(ctx, async (tx, tctx) => {
      const row = await this.require(id, tx);
      await this.deps.authz.assert(ctx, 'core.task.assign', {
        entity: this.ref(row.id),
        attributes: { module: row.module, createdBy: row.createdBy },
      });
      this.requireState(row, ACTIVE_TASK_STATUSES, to.userId ? 'in_progress' : 'open');
      if (to.userId) await this.assertAssignableUser(tx, to.userId, row);
      const status: TaskStatus =
        row.status === 'blocked' ? 'blocked' : to.userId ? 'in_progress' : 'open';
      const next = await this.transition(
        tctx,
        tx,
        row,
        {
          assigneeId: to.userId ?? null,
          ...(to.role ? { assigneeRole: to.role } : {}),
          status,
        },
        why,
      );
      const view = await this.viewIn(tx, next);
      await this.deps.events.publish(tctx, coreTaskAssigned, this.payload(view));
      return view;
    });
  }

  async claim(ctx: RequestContext, id: UUID): Promise<TaskView> {
    const roles = await this.rolesOf(ctx);
    return this.inTx(ctx, async (tx, tctx) => {
      const row = await this.require(id, tx);
      if (this.excluded(row) === ctx.actor.id) fail('FORBIDDEN', 'errors.tasks.second_person');
      if (!this.inQueue(row, ctx.actor.id, roles)) fail('FORBIDDEN', 'errors.tasks.not_in_queue');
      this.requireState(row, ['open'], 'in_progress');
      const next = await this.transition(tctx, tx, row, {
        status: 'in_progress',
        assigneeId: ctx.actor.id,
      });
      const view = await this.viewIn(tx, next);
      await this.deps.events.publish(tctx, coreTaskAssigned, this.payload(view));
      return view;
    });
  }

  private async requireAssignee(ctx: RequestContext, row: Task): Promise<void> {
    if (this.excluded(row) === ctx.actor.id) fail('FORBIDDEN', 'errors.tasks.second_person');
    if (row.assigneeId === ctx.actor.id) return;
    const roles = await this.rolesOf(ctx);
    if (!this.inQueue(row, ctx.actor.id, roles)) fail('FORBIDDEN', 'errors.tasks.not_assignee');
  }

  async block(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView> {
    const why = reasonSchema.safeParse(reason ?? '');
    if (!why.success) fail('REASON_REQUIRED', 'errors.tasks.reason_required');
    return this.inTx(ctx, async (tx, tctx) => {
      const row = await this.require(id, tx);
      await this.requireAssignee(ctx, row);
      this.requireState(row, ['in_progress'], 'blocked');
      const next = await this.transition(
        tctx,
        tx,
        row,
        { status: 'blocked', blockedReason: why.data },
        why.data,
      );
      return this.viewIn(tx, next);
    });
  }

  async complete(ctx: RequestContext, id: UUID, outcome?: string): Promise<TaskView> {
    const result = outcome?.trim() || undefined;
    if (result && result.length > MAX_OUTCOME_LENGTH)
      fail('VALIDATION', 'errors.tasks.outcome_long');
    return this.inTx(ctx, async (tx, tctx) => {
      const row = await this.require(id, tx);
      await this.requireAssignee(ctx, row);
      const def = this.types.list().find((t) => t.code === row.type);
      const needsOutcome = !!row.deadlineId || !!def?.requiresOutcome;
      if (needsOutcome && !result) fail('VALIDATION', 'errors.tasks.outcome_required');
      this.requireState(row, ACTIVE_TASK_STATUSES, 'done');
      const now = this.now();
      const next = await this.transition(tctx, tx, row, {
        status: 'done',
        assigneeId: row.assigneeId ?? ctx.actor.id,
        completedBy: ctx.actor.id,
        completedAt: now,
        ...(result ? { outcome: result } : {}),
      });
      if (row.type === SECOND_PERSON_CHECK_TASK_TYPE) {
        const params = (row.titleParams ?? {}) as Record<string, JsonValue>;
        await this.deps.audit.record(tctx, {
          action: 'verify_second_person',
          entity: this.ref(row.id),
          after: {
            entity: { module: row.entityModule, type: row.entityType, id: row.entityId },
            fieldPath: params.field ?? null,
            valueHash: params.valueHash ?? null,
            enteredBy: row.createdBy,
            verifiedBy: ctx.actor.id,
            ...(result ? { outcome: result } : {}),
          },
        });
      }
      const view = await this.viewIn(tx, next);
      await this.deps.events.publish(tctx, coreTaskCompleted, this.payload(view));
      return view;
    });
  }

  async cancel(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView> {
    const why = reasonSchema.safeParse(reason ?? '');
    if (!why.success) fail('REASON_REQUIRED', 'errors.tasks.reason_required');
    return this.inTx(ctx, async (tx, tctx) => {
      const row = await this.require(id, tx);
      if (row.createdBy !== ctx.actor.id && !(await this.canAssign(ctx, row))) {
        fail('FORBIDDEN', 'errors.tasks.cannot_cancel');
      }
      this.requireState(row, ACTIVE_TASK_STATUSES, 'cancelled');
      const next = await this.transition(tctx, tx, row, { status: 'cancelled' }, why.data);
      return this.viewIn(tx, next);
    });
  }

  async requestSecondPersonCheck(
    ctx: RequestContext,
    input: SecondPersonCheckInput,
  ): Promise<TaskView> {
    if (!entityRefSchema.safeParse(input.entity).success) {
      fail('VALIDATION', 'errors.tasks.bad_entity');
    }
    if (!sha256HexSchema.safeParse(input.valueHash).success) {
      fail('VALIDATION', 'errors.tasks.value_hash');
    }
    if (!FIELD_PATH.test(input.fieldPath)) fail('VALIDATION', 'errors.tasks.field_path');
    const roles = await this.rolesOf(ctx);
    const role = input.assigneeRole ?? roles.find((r) => !ROLES_WITHOUT_QUEUE.has(r)) ?? 'qa';
    return this.createRow(
      ctx,
      {
        type: SECOND_PERSON_CHECK_TASK_TYPE,
        entity: input.entity,
        titleParams: { field: input.fieldPath },
        assigneeRole: role,
        priority: 'high',
        ...(input.dueAt ? { dueAt: input.dueAt } : {}),
      },
      { titleParams: { valueHash: input.valueHash } },
    );
  }
}
