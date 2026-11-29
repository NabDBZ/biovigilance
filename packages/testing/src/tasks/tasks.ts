/**
 * Simulacre en mémoire de `TaskService` (M0 §3.3, §7.1.8) : `open` → `in_progress` →
 * `blocked` / `done` / `cancelled`, files par rôle, résultat obligatoire si la tâche est liée à
 * une échéance ou si son type l'exige, double vérification par une seconde personne
 * (REQ-M0-035). Écritures auditées ; `core.task.assigned` et `core.task.completed` publiés.
 *
 * @packageDocumentation
 */
import {
  coreTaskAssigned,
  coreTaskCompleted,
  createTaskInputSchema,
  sha256HexSchema,
  taskTypeDefSchema,
  type CreateTaskInput,
  type EntityRef,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TaskStatus,
  type TaskTypeDef,
  type TaskService,
  type TaskView,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  fail,
  m0Ref,
  paginate,
  parseOrFail,
  requirePermission,
  requireReason,
  resolveKit,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';

/** Type de la tâche de double vérification (REQ-M0-035). */
export const SECOND_PERSON_CHECK_TASK_TYPE = 'core.second_person_check';

/** Types de tâches propres à M0, toujours connus du simulacre. */
export const CORE_TASK_TYPES: readonly TaskTypeDef[] = [
  {
    code: SECOND_PERSON_CHECK_TASK_TYPE,
    module: 'm0',
    titleKey: 'tasks.core.second_person_check',
    requiresOutcome: true,
  },
  {
    code: 'core.deadline.late_justification',
    module: 'm0',
    titleKey: 'tasks.core.deadline_late_justification',
    requiresOutcome: true,
  },
  {
    code: 'core.signature.step',
    module: 'm0',
    titleKey: 'tasks.core.signature_step',
    requiresOutcome: false,
  },
  {
    code: 'core.import.review',
    module: 'm0',
    titleKey: 'tasks.core.import_review',
    requiresOutcome: false,
  },
];

interface TaskRecord {
  view: TaskView;
  createdBy: UUID;
  /** Personne exclue (double vérification : l'auteur ne vérifie pas son propre travail). */
  excludedUserId?: UUID;
  /** Champ vérifié (double vérification). */
  check?: { fieldPath: string; valueHash: string };
  outcome?: string;
}

/** Options du simulacre de tâches. */
export interface InMemoryTaskOptions extends BusinessMockOptions {
  /**
   * Types déclarés par les modules. Si la liste est fournie, un type inconnu est refusé
   * (`VALIDATION`) ; les types `core.*` de {@link CORE_TASK_TYPES} sont toujours connus.
   */
  taskTypes?: readonly TaskTypeDef[];
}

function moduleOf(type: string): ModuleCode {
  const prefix = type.split('.')[0];
  return prefix === 'core' || prefix === undefined ? 'm0' : (prefix as ModuleCode);
}

const ACTIVE: readonly TaskStatus[] = ['open', 'in_progress', 'blocked'];

/** Simulacre de `TaskService`. */
export class InMemoryTaskService implements TaskService {
  readonly kit: BusinessKit;
  private readonly tasks = new Map<UUID, TaskRecord>();
  private readonly types = new Map<string, TaskTypeDef>();
  private readonly strictTypes: boolean;

  constructor(options: InMemoryTaskOptions = {}) {
    this.kit = resolveKit(options);
    this.strictTypes = options.taskTypes !== undefined;
    for (const t of [...CORE_TASK_TYPES, ...(options.taskTypes ?? [])]) this.registerType(t);
  }

  /** Déclare un type de tâche. */
  registerType(def: TaskTypeDef): void {
    const parsed = parseOrFail(taskTypeDefSchema, def);
    if (moduleOf(parsed.code) !== parsed.module) {
      fail('VALIDATION', 'tasks.errors.type_prefix', { type: parsed.code });
    }
    this.types.set(parsed.code, parsed);
  }

  /** Tâche par identifiant (sans contrôle d'accès, outil de test). */
  peek(id: UUID): TaskView & { outcome?: string } {
    const r = this.require(id);
    return { ...r.view, ...(r.outcome ? { outcome: r.outcome } : {}) };
  }

  /** Tâche (hors contrat : endpoint `GET /tasks/{id}`). */
  async get(ctx: RequestContext, id: UUID): Promise<TaskView> {
    const rec = this.require(id);
    if (!this.visibleTo(ctx, rec) && !ctx.actor.permissions.has('core.task.assign')) {
      fail('FORBIDDEN', 'tasks.errors.not_visible');
    }
    return { ...rec.view };
  }

  private require(id: UUID): TaskRecord {
    const t = this.tasks.get(id);
    if (!t) fail('NOT_FOUND', 'tasks.errors.not_found', { taskId: id });
    return t;
  }

  private visibleTo(ctx: RequestContext, rec: TaskRecord, includeRoles = true): boolean {
    const v = rec.view;
    if (ctx.actor.id === rec.excludedUserId) return false;
    if (v.assigneeUserId === ctx.actor.id) return true;
    return (
      includeRoles &&
      !v.assigneeUserId &&
      !!v.assigneeRole &&
      ctx.actor.roles.includes(v.assigneeRole)
    );
  }

  private requireState(rec: TaskRecord, allowed: readonly TaskStatus[], to: TaskStatus): void {
    if (!allowed.includes(rec.view.status)) {
      fail('INVALID_STATE', 'tasks.errors.invalid_state', { status: rec.view.status, to });
    }
  }

  private async write(
    ctx: TxRequestContext,
    rec: TaskRecord,
    before: Partial<TaskView>,
    reason?: string,
  ): Promise<void> {
    await this.kit.audit(ctx, {
      action: 'status_change',
      entity: m0Ref('task', rec.view.id),
      before: {
        ...(before.status ? { status: before.status } : {}),
        ...(before.assigneeUserId ? { assigneeUserId: before.assigneeUserId } : {}),
        ...(before.assigneeRole ? { assigneeRole: before.assigneeRole } : {}),
      },
      after: {
        status: rec.view.status,
        ...(rec.view.assigneeUserId ? { assigneeUserId: rec.view.assigneeUserId } : {}),
        ...(rec.view.assigneeRole ? { assigneeRole: rec.view.assigneeRole } : {}),
      },
      ...(reason ? { reason } : {}),
    });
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

  async create(ctx: RequestContext, input: CreateTaskInput): Promise<TaskView> {
    const parsed = parseOrFail(createTaskInputSchema, input);
    const def = this.types.get(parsed.type);
    if (!def && (this.strictTypes || parsed.type.startsWith('core.'))) {
      fail('VALIDATION', 'tasks.errors.unknown_type', { type: parsed.type });
    }
    if (parsed.deadlineId && !parsed.dueAt) {
      fail('VALIDATION', 'tasks.errors.deadline_due_at_required');
    }
    const role = parsed.assigneeRole ?? def?.defaultRole;
    const params = Object.entries(parsed.titleParams ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
    const titleKey = def?.titleKey ?? parsed.type;
    return this.kit.run(ctx, async (tctx) => {
      const view: TaskView = {
        id: this.kit.id(),
        number: this.kit.numbers.next('TSK'),
        type: parsed.type,
        module: def?.module ?? moduleOf(parsed.type),
        title: params ? `${titleKey} ${params}` : titleKey,
        entity: { ...parsed.entity },
        ...(parsed.assigneeUserId ? { assigneeUserId: parsed.assigneeUserId } : {}),
        ...(role ? { assigneeRole: role } : {}),
        ...(parsed.dueAt ? { dueAt: parsed.dueAt } : {}),
        status: 'open',
        priority: parsed.priority ?? 'normal',
        ...(parsed.deadlineId && parsed.dueAt
          ? { deadline: { id: parsed.deadlineId, dueAt: parsed.dueAt, status: 'open' } }
          : {}),
      };
      const rec: TaskRecord = { view, createdBy: ctx.actor.id };
      this.tasks.set(view.id, rec);
      this.kit.onRollback(tctx, () => this.tasks.delete(view.id));
      await this.kit.audit(tctx, {
        action: 'create',
        entity: m0Ref('task', view.id),
        after: {
          number: view.number,
          type: view.type,
          status: view.status,
          entity: { ...view.entity },
          ...(parsed.deadlineId ? { deadlineId: parsed.deadlineId } : {}),
        },
      });
      if (view.assigneeUserId || view.assigneeRole) {
        await this.kit.publish(tctx, coreTaskAssigned, this.payload(view));
      }
      return { ...view };
    });
  }

  async assign(
    ctx: RequestContext,
    id: UUID,
    to: { userId?: UUID; role?: string },
    reason?: string,
  ): Promise<TaskView> {
    requirePermission(ctx, 'core.task.assign');
    const rec = this.require(id);
    if (!to.userId && !to.role) fail('VALIDATION', 'tasks.errors.assignee_required');
    if (to.userId && to.userId === rec.excludedUserId) {
      fail('FORBIDDEN', 'tasks.errors.second_person');
    }
    this.requireState(rec, ACTIVE, to.userId ? 'in_progress' : 'open');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec);
      const before = { ...rec.view };
      if (to.userId) rec.view.assigneeUserId = to.userId;
      else delete rec.view.assigneeUserId;
      if (to.role) rec.view.assigneeRole = to.role;
      if (rec.view.status === 'open' && to.userId) rec.view.status = 'in_progress';
      if (!to.userId && rec.view.status === 'in_progress') rec.view.status = 'open';
      await this.write(tctx, rec, before, reason?.trim() || undefined);
      await this.kit.publish(tctx, coreTaskAssigned, this.payload(rec.view));
      return { ...rec.view };
    });
  }

  async claim(ctx: RequestContext, id: UUID): Promise<TaskView> {
    const rec = this.require(id);
    if (ctx.actor.id === rec.excludedUserId) fail('FORBIDDEN', 'tasks.errors.second_person');
    if (!this.visibleTo(ctx, rec)) fail('FORBIDDEN', 'tasks.errors.not_in_queue');
    this.requireState(rec, ['open'], 'in_progress');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec);
      const before = { ...rec.view };
      rec.view.status = 'in_progress';
      rec.view.assigneeUserId = ctx.actor.id;
      await this.write(tctx, rec, before);
      await this.kit.publish(tctx, coreTaskAssigned, this.payload(rec.view));
      return { ...rec.view };
    });
  }

  private requireAssignee(ctx: RequestContext, rec: TaskRecord): void {
    if (ctx.actor.id === rec.excludedUserId) fail('FORBIDDEN', 'tasks.errors.second_person');
    if (rec.view.assigneeUserId !== ctx.actor.id && !this.visibleTo(ctx, rec)) {
      fail('FORBIDDEN', 'tasks.errors.not_assignee');
    }
  }

  async block(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView> {
    const why = requireReason(reason);
    const rec = this.require(id);
    this.requireAssignee(ctx, rec);
    this.requireState(rec, ['in_progress'], 'blocked');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec);
      const before = { ...rec.view };
      rec.view.status = 'blocked';
      await this.write(tctx, rec, before, why);
      return { ...rec.view };
    });
  }

  async complete(ctx: RequestContext, id: UUID, outcome?: string): Promise<TaskView> {
    const rec = this.require(id);
    this.requireAssignee(ctx, rec);
    const needsOutcome = !!rec.view.deadline || !!this.types.get(rec.view.type)?.requiresOutcome;
    const result = outcome?.trim();
    if (needsOutcome && !result) fail('VALIDATION', 'tasks.errors.outcome_required');
    this.requireState(rec, ACTIVE, 'done');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec);
      const before = { ...rec.view };
      rec.view.status = 'done';
      if (!rec.view.assigneeUserId) rec.view.assigneeUserId = ctx.actor.id;
      if (result) rec.outcome = result;
      await this.write(tctx, rec, before);
      if (rec.check) {
        await this.kit.audit(tctx, {
          action: 'verify_second_person',
          entity: m0Ref('task', rec.view.id),
          after: {
            entity: { ...rec.view.entity },
            fieldPath: rec.check.fieldPath,
            valueHash: rec.check.valueHash,
            ...(result ? { outcome: result } : {}),
          },
        });
      }
      await this.kit.publish(tctx, coreTaskCompleted, this.payload(rec.view));
      return { ...rec.view };
    });
  }

  async cancel(ctx: RequestContext, id: UUID, reason: string): Promise<TaskView> {
    const why = requireReason(reason);
    const rec = this.require(id);
    if (rec.createdBy !== ctx.actor.id && !ctx.actor.permissions.has('core.task.assign')) {
      fail('FORBIDDEN', 'tasks.errors.cannot_cancel');
    }
    this.requireState(rec, ACTIVE, 'cancelled');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec);
      const before = { ...rec.view };
      rec.view.status = 'cancelled';
      await this.write(tctx, rec, before, why);
      return { ...rec.view };
    });
  }

  async myQueue(
    ctx: RequestContext,
    filter: { includeRoleQueues?: boolean; status?: TaskStatus[] } = {},
    page: PageRequest = {},
  ): Promise<Page<TaskView>> {
    const items = [...this.tasks.values()]
      .filter((r) => this.visibleTo(ctx, r, filter.includeRoleQueues ?? true))
      .filter((r) =>
        filter.status ? filter.status.includes(r.view.status) : ACTIVE.includes(r.view.status),
      )
      .map((r) => ({ ...r.view }))
      .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
    return paginate(items, page);
  }

  async overdue(ctx: RequestContext, filter: { module?: ModuleCode } = {}): Promise<TaskView[]> {
    const now = this.kit.clock.now().getTime();
    const all = ctx.actor.permissions.has('core.task.assign');
    return [...this.tasks.values()]
      .filter((r) => all || this.visibleTo(ctx, r))
      .filter((r) => !filter.module || r.view.module === filter.module)
      .filter((r) => ACTIVE.includes(r.view.status))
      .filter((r) => r.view.dueAt !== undefined && Date.parse(r.view.dueAt) < now)
      .map((r) => ({ ...r.view }));
  }

  async requestSecondPersonCheck(
    ctx: RequestContext,
    input: { entity: EntityRef; fieldPath: string; valueHash: string },
  ): Promise<TaskView> {
    parseOrFail(sha256HexSchema, input.valueHash);
    if (!/^[A-Za-z0-9_.[\]$-]{1,200}$/.test(input.fieldPath)) {
      fail('VALIDATION', 'tasks.errors.field_path');
    }
    return this.kit.run(ctx, async (tctx) => {
      const view = await this.create(tctx, {
        type: SECOND_PERSON_CHECK_TASK_TYPE,
        entity: input.entity,
        titleParams: { field: input.fieldPath },
        assigneeRole: ctx.actor.roles[0] ?? 'qa',
        priority: 'high',
      });
      const rec = this.require(view.id);
      rec.excludedUserId = ctx.actor.id;
      rec.check = { fieldPath: input.fieldPath, valueHash: input.valueHash };
      return { ...rec.view };
    });
  }
}
