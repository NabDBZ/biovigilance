/**
 * Service d'échéances persistant (M0 §6.1, §7.1.6 ; lot M0-45) sur PostgreSQL (`deadlines`).
 *
 * - `schedule` : règle déclarée dans le manifeste **du module appelant** (une règle d'un autre
 *   module est refusée : 04 §2 règle 2), calcul par `computeDetailed` avec les flags et les jours
 *   fériés approuvés, instantané figé (`rule_snapshot`, `rule_version`), preuve du jour 0
 *   obligatoire, idempotent sur (règle, entité, jour 0).
 * - `markMet` : **module propriétaire seulement** (INT-03), preuve admise par la règle,
 *   `metAt` (instant de la preuve, ex. réception officielle) et `met_evidence` ; une échéance
 *   `missed` le reste avec `met_at` et `late_by_minutes` (M0 §3.3).
 * - `waive` : permission `core.deadline.waive`, justification et signature `approved` du
 *   demandeur ; `restart` : `superseded` + échéance enfant (`parent_deadline_id`, REQ-M0-064).
 *
 * Toute écriture est auditée (`audit.record`) et émet son événement `core.deadline.*` **par
 * l'outbox**, dans la transaction de l'appelant (`ctx.tx`).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import {
  BiovigilError,
  coreDeadlineEscalated,
  coreDeadlineMet,
  coreDeadlineMissed,
  coreDeadlineReminderSent,
  coreDeadlineScheduled,
  coreDeadlineSuperseded,
  coreDeadlineWaived,
  DEADLINE_EVIDENCE_KINDS,
  MAX_PAGE_LIMIT,
  businessDaysFlagKey,
  entityRefSchema,
  holidayExtensionFlagKey,
  isoDateSchema,
  isoInstantSchema,
  reasonSchema,
  scheduleInputSchema,
  uuidSchema,
  type AuditService,
  type AuthzService,
  type Clock,
  type DeadlineComputationResult,
  type DeadlineMetEvidence,
  type DeadlineQuery,
  type DeadlineRuleDef,
  type DeadlineService,
  type DeadlineView,
  type EntityRef,
  type EventBus,
  type HolidayProvider,
  type IsoDate,
  type IsoInstant,
  type JsonValue,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type ScheduleInput,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import {
  computeDetailed,
  computeWithCalendar,
  type ComputeOptions,
  type DeadlineComputationDetail,
} from '../compute/compute.js';
import { SystemClock } from '../clock/clock.js';
import { PrismaHolidayRepository, dbDateOf, isoDateOf } from '../holidays/repository.js';
import { PrismaSettingsReader, txOf, type Db, type FlagReader } from './db.js';
import type { DeadlineRuleRegistry } from './rules.js';
import { buildSnapshot, readSnapshot, type RuleSnapshot } from './snapshot.js';

/** Ligne `deadlines`. */
export type DeadlineRow = Prisma.DeadlineGetPayload<object>;

type TxCtx = RequestContext & { tx: TxClient };

/** Preuve de respect, avec l'instant de la preuve (`metAt`, défaut : maintenant ; INT-03). */
export interface MarkMetEvidence extends DeadlineMetEvidence {
  /** Instant de la preuve : réception officielle (`hcOfficialReceiptAt`) ou envoi prouvé. */
  metAt?: IsoInstant;
}

/** Options d'un recommencement (règles en heures : nouvel instant du jour 0). */
export interface RestartOptions {
  day0At?: IsoInstant;
  dueAt?: IsoInstant;
  notAfter?: IsoInstant;
  day0Evidence?: ScheduleInput['day0Evidence'];
}

/** Dépendances du service. */
export interface PrismaDeadlineServiceOptions {
  prisma: PrismaClient;
  rules: DeadlineRuleRegistry;
  bus: EventBus;
  audit: AuditService;
  clock?: Clock;
  /** Flags (`deadlines.business_days.*`, `deadlines.holiday_extension.*`) ; défaut : en base. */
  flags?: (db: Db) => FlagReader;
  /** Contrôle d'accès ; à défaut, les permissions portées par l'acteur. */
  authz?: Pick<AuthzService, 'assert'>;
  /** Rappels et escalade par défaut (sinon ceux de M0 §6.1). */
  computeDefaults?: Pick<
    ComputeOptions,
    'defaultReminders' | 'defaultShortReminders' | 'defaultEscalation'
  >;
}

const EVENTS = {
  scheduled: coreDeadlineScheduled,
  met: coreDeadlineMet,
  missed: coreDeadlineMissed,
  waived: coreDeadlineWaived,
  superseded: coreDeadlineSuperseded,
  reminderSent: coreDeadlineReminderSent,
  escalated: coreDeadlineEscalated,
} as const;

/** Définitions des événements `core.deadline.*` (contrats). */
export const DEADLINE_EVENTS = EVENTS;

const markMetSchema = z
  .object({
    kind: z.enum(DEADLINE_EVIDENCE_KINDS),
    ref: z.string().trim().min(1).max(500),
    documentId: uuidSchema.optional(),
    metAt: isoInstantSchema.optional(),
  })
  .strict();

/** Tolérance d'horloge acceptée pour un `metAt` futur. */
const MET_AT_FUTURE_TOLERANCE_MS = 60_000;

/** Référence d'audit d'une échéance. */
export function deadlineEntity(id: string): EntityRef {
  return { module: 'm0', type: 'deadline', id: id as UUID };
}

/** Vue publique d'une ligne. */
export function toDeadlineView(r: DeadlineRow): DeadlineView {
  return {
    id: r.id as UUID,
    rule: r.ruleCode,
    ruleVersion: r.ruleVersion,
    entity: { module: r.module as ModuleCode, type: r.entityType, id: r.entityId as UUID },
    day0: isoDateOf(r.day0),
    dueAt: r.dueAt.toISOString(),
    status: r.status,
    ...(r.metAt ? { metAt: r.metAt.toISOString() } : {}),
    ...(r.lateByMinutes !== null ? { lateByMinutes: r.lateByMinutes } : {}),
    escalationLevel: r.escalationLevel,
    ...(r.parentDeadlineId ? { parentDeadlineId: r.parentDeadlineId as UUID } : {}),
  };
}

/** Charge utile des événements de résultat. */
export function outcomePayload(r: DeadlineRow) {
  return {
    deadlineId: r.id as UUID,
    rule: r.ruleCode,
    entity: { module: r.module as ModuleCode, type: r.entityType, id: r.entityId as UUID },
    dueAt: r.dueAt.toISOString(),
    ...(r.metAt ? { metAt: r.metAt.toISOString() } : {}),
    ...(r.lateByMinutes !== null ? { lateByMinutes: r.lateByMinutes } : {}),
  };
}

function auditState(r: DeadlineRow): JsonValue {
  return {
    status: r.status,
    dueAt: r.dueAt.toISOString(),
    metAt: r.metAt ? r.metAt.toISOString() : null,
    lateByMinutes: r.lateByMinutes,
    escalationLevel: r.escalationLevel,
    metEvidence: (r.metEvidence as JsonValue) ?? null,
  };
}

/** Minutes de retard (arrondies au-dessus), ou `null` à temps. */
export function lateMinutes(dueAt: Date, at: Date): number | null {
  const ms = at.getTime() - dueAt.getTime();
  return ms > 0 ? Math.ceil(ms / 60_000) : null;
}

function zodIssues(error: z.ZodError): string[] {
  // Chemins et codes seulement : jamais la valeur refusée.
  return error.issues.map((i) => `${i.path.join('.')}:${i.code}`);
}

/** Verrouille la ligne d'une échéance et la relit. */
export async function lockDeadline(db: Db, id: string): Promise<DeadlineRow> {
  if (!uuidSchema.safeParse(id).success) {
    throw new BiovigilError('NOT_FOUND', 'errors.deadlines.not_found', { deadlineId: String(id) });
  }
  await db.$queryRaw`SELECT id FROM deadlines WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await db.deadline.findUnique({ where: { id } });
  if (!row) throw new BiovigilError('NOT_FOUND', 'errors.deadlines.not_found', { deadlineId: id });
  return row;
}

interface Cursor {
  dueAt: string;
  id: string;
}

function encodeCursor(c: Cursor): string {
  return Buffer.from(`${c.dueAt}|${c.id}`, 'utf8').toString('base64url');
}

function decodeCursor(s: string): Cursor {
  const [dueAt, id] = Buffer.from(s, 'base64url').toString('utf8').split('|');
  if (
    !dueAt ||
    !id ||
    !isoInstantSchema.safeParse(dueAt).success ||
    !uuidSchema.safeParse(id).success
  ) {
    throw new BiovigilError('VALIDATION', 'errors.pagination.invalid_cursor');
  }
  return { dueAt, id };
}

/** Service d'échéances PostgreSQL. */
export class PrismaDeadlineService {
  readonly clock: Clock;
  readonly rules: DeadlineRuleRegistry;
  readonly holidays: PrismaHolidayRepository;
  private readonly prisma: PrismaClient;
  private readonly bus: EventBus;
  private readonly audit: AuditService;
  private readonly flags: (db: Db) => FlagReader;
  private readonly authz?: Pick<AuthzService, 'assert'>;
  private readonly defaults: PrismaDeadlineServiceOptions['computeDefaults'];

  constructor(opts: PrismaDeadlineServiceOptions) {
    this.prisma = opts.prisma;
    this.rules = opts.rules;
    this.bus = opts.bus;
    this.audit = opts.audit;
    this.clock = opts.clock ?? new SystemClock();
    this.flags = opts.flags ?? ((db) => new PrismaSettingsReader(db));
    this.authz = opts.authz;
    this.defaults = opts.computeDefaults ?? {};
    this.holidays = new PrismaHolidayRepository({
      prisma: opts.prisma,
      audit: opts.audit,
      clock: this.clock,
    });
  }

  /** Vue du service limitée à un module : il ne planifie et ne marque que ses propres règles. */
  forModule(module: ModuleCode): DeadlineService {
    return {
      compute: (rule, input, calendar) => this.compute(rule, input, calendar),
      schedule: (ctx, input) => this.schedule(module, ctx, input),
      markMet: (ctx, id, evidence) => this.markMet(module, ctx, id, evidence),
      waive: (ctx, id, justification, signatureId) =>
        this.waive(ctx, id, justification, signatureId),
      restart: (ctx, id, newDay0, reason) => this.restart(module, ctx, id, newDay0, reason),
      listForEntity: (entity) => this.listForEntity(entity),
      query: (ctx, filter, page) => this.query(ctx, filter, page),
    };
  }

  /** Calcul pur (aperçu ; aucun flag lu : valeurs prudentes). */
  compute(
    rule: DeadlineRuleDef,
    input: Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt' | 'notAfter'>,
    calendar?: HolidayProvider,
  ): DeadlineComputationResult {
    return computeWithCalendar(rule, input, calendar);
  }

  /** Calcul détaillé d'une règle déclarée, avec flags et jours fériés en base (aperçu, E4). */
  async preview(
    code: string,
    input: Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt' | 'notAfter'>,
  ): Promise<DeadlineComputationDetail> {
    const rule = this.rules.get(code);
    return (await this.computeFor(this.prisma, rule, input)).detail;
  }

  private async computeFor(
    db: Db,
    rule: DeadlineRuleDef,
    input: Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt' | 'notAfter'>,
  ): Promise<{ detail: DeadlineComputationDetail; flags: RuleSnapshot['flags'] }> {
    const reader = this.flags(db);
    const flags = {
      businessDays:
        rule.computation.kind === 'business_days'
          ? await reader.flag(businessDaysFlagKey(rule.code))
          : false,
      holidayExtension:
        rule.holidayPolicy === 'extend_to_next_business_day'
          ? await reader.flag(holidayExtensionFlagKey(rule.code))
          : false,
    };
    const calendars = rule.holidayCalendars ?? [];
    const holidays = calendars.length > 0 ? await this.holidays.provider(calendars, db) : undefined;
    const approved = new Set<string>([
      ...(flags.businessDays ? [businessDaysFlagKey(rule.code)] : []),
      ...(flags.holidayExtension ? [holidayExtensionFlagKey(rule.code)] : []),
    ]);
    const detail = computeDetailed(rule, input, {
      ...this.defaults,
      now: this.clock.now(),
      isFlagApproved: (k) => approved.has(k),
      ...(holidays ? { holidays } : {}),
    });
    return { detail, flags };
  }

  /** Planifie une échéance d'une règle du module `module` (idempotent). */
  async schedule(module: ModuleCode, ctx: TxCtx, input: ScheduleInput): Promise<DeadlineView> {
    this.requireTx(ctx);
    const parsed = scheduleInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_input', {
        issues: zodIssues(parsed.error),
      });
    }
    const rule = this.rules.get(input.rule);
    if (rule.module !== module) {
      throw new BiovigilError('FORBIDDEN', 'errors.deadlines.foreign_rule', {
        rule: rule.code,
        module,
      });
    }
    return this.create(ctx, rule, parsed.data as ScheduleInput, null);
  }

  private async create(
    ctx: TxCtx,
    rule: DeadlineRuleDef,
    input: ScheduleInput,
    parentId: string | null,
  ): Promise<DeadlineView> {
    if (input.entity.module !== rule.module) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.entity_module', {
        rule: rule.code,
        entityModule: input.entity.module,
      });
    }
    const evidence = input.day0Evidence;
    if (!evidence || (!evidence.documentId && !evidence.note?.trim())) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.day0_evidence_required', {
        rule: rule.code,
      });
    }
    if (input.dueAt !== undefined && rule.computation.kind !== 'explicit') {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.due_at_explicit_only', {
        rule: rule.code,
      });
    }
    const db = txOf(ctx);
    const key = `${rule.code}|${input.entity.module}|${input.entity.type}|${input.entity.id}|${input.day0}`;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    if (parentId === null) {
      const existing = await db.deadline.findFirst({
        where: {
          ruleCode: rule.code,
          module: rule.module,
          entityType: input.entity.type,
          entityId: input.entity.id,
          day0: dbDateOf(input.day0),
          status: { not: 'superseded' },
        },
        orderBy: { createdAt: 'asc' },
      });
      if (existing) return toDeadlineView(existing);
    }
    const { detail, flags } = await this.computeFor(db, rule, input);
    const snapshot = buildSnapshot(
      rule,
      detail,
      {
        ...(input.day0At ? { day0At: input.day0At } : {}),
        ...(input.dueAt ? { dueAt: input.dueAt } : {}),
        ...(input.notAfter ? { notAfter: input.notAfter } : {}),
      },
      flags,
      this.clock.now(),
    );
    const row = await db.deadline.create({
      data: {
        ruleCode: rule.code,
        ruleVersion: rule.version,
        ruleSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        module: rule.module,
        entityType: input.entity.type,
        entityId: input.entity.id,
        day0: dbDateOf(input.day0),
        day0At: input.day0At ? new Date(input.day0At) : null,
        day0Evidence: evidence as Prisma.InputJsonValue,
        dueAt: new Date(detail.dueAt),
        ownerUserId: input.owner?.userId ?? null,
        ownerRole: input.owner?.role ?? null,
        parentDeadlineId: parentId,
      },
    });
    const view = toDeadlineView(row);
    await this.audit.record(ctx, {
      action: 'create',
      entity: deadlineEntity(row.id),
      after: {
        rule: rule.code,
        ruleVersion: rule.version,
        entity: view.entity as unknown as JsonValue,
        day0: view.day0,
        dueAt: view.dueAt,
        countedAs: detail.countedAs,
        holidayExtended: detail.holidayExtended,
        cappedByNotAfter: detail.cappedByNotAfter,
        overdueAtPlanning: detail.overdueAtPlanning,
        parentDeadlineId: parentId,
      },
    });
    await this.bus.publish(ctx, EVENTS.scheduled, {
      deadlineId: view.id,
      rule: view.rule,
      entity: view.entity,
      dueAt: view.dueAt,
    });
    return view;
  }

  /** Marque une échéance respectée : module propriétaire seulement (INT-03). */
  async markMet(
    module: ModuleCode,
    ctx: TxCtx,
    id: UUID,
    evidence: MarkMetEvidence,
  ): Promise<DeadlineView> {
    this.requireTx(ctx);
    const parsed = markMetSchema.safeParse(evidence);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_evidence', {
        issues: zodIssues(parsed.error),
      });
    }
    const ev = parsed.data;
    const db = txOf(ctx);
    const row = await lockDeadline(db, id);
    if (row.module !== module) {
      throw new BiovigilError('FORBIDDEN', 'errors.deadlines.not_owner', {
        deadlineId: id,
        module,
      });
    }
    if (!(row.status === 'open' || row.status === 'missed') || row.metAt) {
      throw new BiovigilError('INVALID_STATE', 'errors.deadlines.not_open', {
        deadlineId: id,
        status: row.status,
      });
    }
    const snapshot = readSnapshot(row.ruleSnapshot);
    if (!snapshot.rule.evidenceKinds.includes(ev.kind)) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.evidence_kind', {
        deadlineId: id,
        kind: ev.kind,
      });
    }
    if (ev.kind === 'manual_with_document') await this.assertManualEvidence(db, ev);
    const now = this.clock.now();
    const metAt = ev.metAt ? new Date(ev.metAt) : now;
    if (metAt.getTime() > now.getTime() + MET_AT_FUTURE_TOLERANCE_MS) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.met_at_future', { deadlineId: id });
    }
    const late = lateMinutes(row.dueAt, metAt);
    const status = row.status === 'missed' || late !== null ? 'missed' : 'met';
    const updated = await db.deadline.update({
      where: { id },
      data: {
        status,
        metAt,
        lateByMinutes: late,
        metEvidence: {
          kind: ev.kind,
          ref: ev.ref,
          ...(ev.documentId ? { documentId: ev.documentId } : {}),
          recordedAt: now.toISOString(),
          recordedBy: ctx.actor.id,
        },
      },
    });
    await this.audit.record(ctx, {
      action: 'status_change',
      entity: deadlineEntity(id),
      before: auditState(row),
      after: auditState(updated),
      metadata: { evidenceKind: ev.kind, module },
    });
    if (row.status === 'open' && status === 'missed') {
      await this.bus.publish(ctx, EVENTS.missed, outcomePayload(updated));
    }
    await this.bus.publish(ctx, EVENTS.met, outcomePayload(updated));
    return toDeadlineView(updated);
  }

  private async assertManualEvidence(db: Db, ev: z.infer<typeof markMetSchema>): Promise<void> {
    if (!ev.documentId || !uuidSchema.safeParse(ev.ref).success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.manual_evidence_incomplete');
    }
    const sig = await db.signature.findUnique({ where: { id: ev.ref } });
    if (!sig || sig.meaning !== 'approved' || sig.invalidatedAt) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.manual_evidence_signature');
    }
  }

  /** Dérogation : permission `core.deadline.waive`, justification et signature `approved`. */
  async waive(
    ctx: TxCtx,
    id: UUID,
    justification: string,
    signatureId: UUID,
  ): Promise<DeadlineView> {
    this.requireTx(ctx);
    const db = txOf(ctx);
    const row = await lockDeadline(db, id);
    const entity = deadlineEntity(id);
    if (this.authz) await this.authz.assert(ctx, 'core.deadline.waive', { entity });
    else if (!ctx.actor.permissions.has('core.deadline.waive')) {
      throw new BiovigilError('FORBIDDEN', 'errors.authz.forbidden', {
        permission: 'core.deadline.waive',
      });
    }
    const reason = reasonSchema.safeParse(justification);
    if (!reason.success) {
      throw new BiovigilError('REASON_REQUIRED', 'errors.deadlines.justification_required');
    }
    if (!uuidSchema.safeParse(signatureId).success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.signature_required');
    }
    const sig = await db.signature.findUnique({ where: { id: signatureId } });
    if (
      !sig ||
      sig.meaning !== 'approved' ||
      sig.invalidatedAt ||
      sig.signerUserId !== ctx.actor.id
    ) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.signature_invalid', { signatureId });
    }
    if (row.status !== 'open') {
      throw new BiovigilError('INVALID_STATE', 'errors.deadlines.not_open', {
        deadlineId: id,
        status: row.status,
      });
    }
    const updated = await db.deadline.update({
      where: { id },
      data: { status: 'waived', justification: reason.data },
    });
    await this.audit.record(ctx, {
      action: 'status_change',
      entity,
      before: auditState(row),
      after: auditState(updated),
      reason: reason.data,
      metadata: { signatureId },
    });
    await this.bus.publish(ctx, EVENTS.waived, outcomePayload(updated));
    return toDeadlineView(updated);
  }

  /** Recommencement : l'échéance passe à `superseded` et une enfant est créée (REQ-M0-064). */
  async restart(
    module: ModuleCode,
    ctx: TxCtx,
    id: UUID,
    newDay0: IsoDate,
    reason: string,
    opts: RestartOptions = {},
  ): Promise<DeadlineView> {
    this.requireTx(ctx);
    const why = reasonSchema.safeParse(reason);
    if (!why.success) throw new BiovigilError('REASON_REQUIRED', 'errors.deadlines.restart_reason');
    if (!isoDateSchema.safeParse(newDay0).success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_input', {
        issues: ['newDay0:invalid_string'],
      });
    }
    const db = txOf(ctx);
    const row = await lockDeadline(db, id);
    if (row.module !== module) {
      throw new BiovigilError('FORBIDDEN', 'errors.deadlines.not_owner', {
        deadlineId: id,
        module,
      });
    }
    if (!(row.status === 'open' || row.status === 'missed') || row.metAt) {
      throw new BiovigilError('INVALID_STATE', 'errors.deadlines.not_restartable', {
        deadlineId: id,
        status: row.status,
      });
    }
    const rule = this.rules.get(row.ruleCode);
    const updated = await db.deadline.update({
      where: { id },
      data: { status: 'superseded', justification: why.data },
    });
    await this.audit.record(ctx, {
      action: 'status_change',
      entity: deadlineEntity(id),
      before: auditState(row),
      after: auditState(updated),
      reason: why.data,
    });
    await this.bus.publish(ctx, EVENTS.superseded, outcomePayload(updated));
    const entity = entityRefSchema.parse({
      module: row.module,
      type: row.entityType,
      id: row.entityId,
    }) as EntityRef;
    return this.create(
      ctx,
      rule,
      {
        rule: rule.code,
        entity,
        day0: newDay0,
        ...(opts.day0At ? { day0At: opts.day0At } : {}),
        ...(opts.dueAt ? { dueAt: opts.dueAt } : {}),
        ...(opts.notAfter ? { notAfter: opts.notAfter } : {}),
        day0Evidence: opts.day0Evidence ?? { note: why.data },
        owner: {
          ...(row.ownerUserId ? { userId: row.ownerUserId as UUID } : {}),
          ...(row.ownerRole ? { role: row.ownerRole } : {}),
        },
      },
      id,
    );
  }

  /** Échéances d'une entité (toutes, y compris remplacées), par date de création. */
  async listForEntity(entity: EntityRef): Promise<DeadlineView[]> {
    const rows = await this.prisma.deadline.findMany({
      where: { module: entity.module, entityType: entity.type, entityId: entity.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toDeadlineView);
  }

  /** Une échéance (permission `core.deadline.read`). */
  async get(ctx: RequestContext, id: UUID): Promise<DeadlineView> {
    await this.assertRead(ctx);
    if (!uuidSchema.safeParse(id).success) {
      throw new BiovigilError('NOT_FOUND', 'errors.deadlines.not_found', {
        deadlineId: String(id),
      });
    }
    const row = await this.prisma.deadline.findUnique({ where: { id } });
    if (!row)
      throw new BiovigilError('NOT_FOUND', 'errors.deadlines.not_found', { deadlineId: id });
    return toDeadlineView(row);
  }

  /** Historique des rappels et escalades d'une échéance (écran E4). */
  async history(
    ctx: RequestContext,
    id: UUID,
  ): Promise<{ kind: string; offsetLabel: string; sentAt: IsoInstant; recipientCount: number }[]> {
    await this.assertRead(ctx);
    const rows = await this.prisma.deadlineReminder.findMany({
      where: { deadlineId: id },
      orderBy: [{ sentAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      kind: r.kind,
      offsetLabel: r.offsetLabel,
      sentAt: r.sentAt.toISOString(),
      recipientCount: r.recipients.length,
    }));
  }

  /** Consultation paginée (échéance croissante). */
  async query(
    ctx: RequestContext,
    filter: DeadlineQuery,
    page: PageRequest = {},
  ): Promise<Page<DeadlineView>> {
    await this.assertRead(ctx);
    const limit = Math.min(Math.max(page.limit ?? 50, 1), MAX_PAGE_LIMIT);
    const where: Prisma.DeadlineWhereInput = {};
    if (filter.status?.length) where.status = { in: filter.status };
    if (filter.module) where.module = filter.module;
    if (filter.ownerUserId) where.ownerUserId = filter.ownerUserId;
    if (filter.rule) where.ruleCode = filter.rule;
    if (filter.entityType) where.entityType = filter.entityType;
    if (filter.entityId) where.entityId = filter.entityId;
    const and: Prisma.DeadlineWhereInput[] = [];
    if (filter.dueBefore) and.push({ dueAt: { lt: new Date(filter.dueBefore) } });
    if (page.cursor) {
      const c = decodeCursor(page.cursor);
      const d = new Date(c.dueAt);
      and.push({ OR: [{ dueAt: { gt: d } }, { dueAt: d, id: { gt: c.id } }] });
    }
    if (and.length) where.AND = and;
    const rows = await this.prisma.deadline.findMany({
      where,
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit).map(toDeadlineView);
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    return {
      items,
      ...(last
        ? { nextCursor: encodeCursor({ dueAt: last.dueAt.toISOString(), id: last.id }) }
        : {}),
    } as Page<DeadlineView>;
  }

  private async assertRead(ctx: RequestContext): Promise<void> {
    if (this.authz) return this.authz.assert(ctx, 'core.deadline.read');
    if (!ctx.actor.permissions.has('core.deadline.read')) {
      throw new BiovigilError('FORBIDDEN', 'errors.authz.forbidden', {
        permission: 'core.deadline.read',
      });
    }
  }

  private requireTx(ctx: RequestContext): asserts ctx is TxCtx {
    if (!ctx?.tx) throw new BiovigilError('INVALID_STATE', 'errors.deadlines.transaction_required');
  }
}
