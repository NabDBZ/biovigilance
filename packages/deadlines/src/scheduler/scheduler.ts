/**
 * Travailleur planifié des échéances (M0 §6.1 « Rappels », « Escalade », « Horloge »), exécuté
 * chaque minute par BullMQ ({@link DeadlineSchedulerRunner}) ou directement par les tests
 * (`FakeClock`).
 *
 * Un cycle (`tick`) :
 * 1. **manquements** : toute échéance `open` dont `due_at` est dépassé passe à `missed`
 *    (`late_by_minutes` = retard constaté), audit + `core.deadline.missed` par l'outbox, dans la
 *    même transaction ;
 * 2. **rappels** (échéances `open`) : chaque rappel du plan figé dont l'instant est atteint est
 *    envoyé **une seule fois** (idempotence par `deadline_reminders(kind, offset_label)` sous
 *    verrou de ligne), enregistré, notifié et suivi de `core.deadline.reminder_sent` ;
 * 3. **escalades** (échéances `open` ou `missed` sans preuve) : chaque niveau atteint et non
 *    encore franchi est enregistré, notifié, audité (`escalation_level`) et suivi de
 *    `core.deadline.escalated`.
 *
 * Chaque échéance est traitée dans sa propre transaction : un échec n'arrête pas le cycle.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import {
  type Actor,
  type AuditService,
  type Clock,
  type EventBus,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { SystemClock } from '../clock/clock.js';
import {
  PrismaSettingsReader,
  substituteOwner,
  uuidsOf,
  type Db,
  type ResolvedRecipient,
} from '../service/db.js';
import {
  DEADLINE_EVENTS,
  deadlineEntity,
  lockDeadline,
  outcomePayload,
  toDeadlineView,
  type DeadlineRow,
} from '../service/service.js';
import { readSnapshot } from '../service/snapshot.js';
import {
  RecipientOnlyDispatcher,
  type DeadlineAlert,
  type DeadlineAlertDispatcher,
} from './dispatcher.js';

/** Identifiant de l'acteur `system` (identique à celui du bus). */
export const DEADLINES_SYSTEM_ACTOR_ID = '00000000-0000-7000-8000-000000000001' as UUID;

/** Rapport d'un cycle. */
export interface TickReport {
  missed: number;
  reminders: number;
  escalations: number;
  failures: number;
}

/** Options du travailleur. */
export interface DeadlineSchedulerOptions {
  prisma: PrismaClient;
  bus: EventBus;
  audit: AuditService;
  clock?: Clock;
  dispatcher?: DeadlineAlertDispatcher;
  /** Échéances traitées par étape et par cycle (défaut 500). */
  batchSize?: number;
  /** Erreur d'une échéance (identifiants et codes seulement, jamais de PII). */
  onError?: (deadlineId: string, error: unknown) => void;
}

function systemActor(): Actor {
  return { kind: 'system', id: DEADLINES_SYSTEM_ACTOR_ID, roles: [], permissions: new Set() };
}

/** Travailleur planifié des échéances. */
export class DeadlineScheduler {
  private readonly prisma: PrismaClient;
  private readonly bus: EventBus;
  private readonly audit: AuditService;
  private readonly clock: Clock;
  private readonly dispatcher: DeadlineAlertDispatcher;
  private readonly batchSize: number;
  private readonly onError: (deadlineId: string, error: unknown) => void;

  constructor(opts: DeadlineSchedulerOptions) {
    this.prisma = opts.prisma;
    this.bus = opts.bus;
    this.audit = opts.audit;
    this.clock = opts.clock ?? new SystemClock();
    this.dispatcher = opts.dispatcher ?? new RecipientOnlyDispatcher();
    this.batchSize = opts.batchSize ?? 500;
    this.onError = opts.onError ?? (() => undefined);
  }

  /** Exécute un cycle complet. */
  async tick(): Promise<TickReport> {
    const report: TickReport = { missed: 0, reminders: 0, escalations: 0, failures: 0 };
    const now = this.clock.now();
    const overdue = await this.prisma.deadline.findMany({
      where: { status: 'open', dueAt: { lt: now } },
      select: { id: true },
      orderBy: { dueAt: 'asc' },
      take: this.batchSize,
    });
    for (const { id } of overdue) {
      await this.guard(id, report, async (ctx, db) => {
        if (await this.markMissed(ctx, db, id)) report.missed += 1;
      });
    }
    const active = await this.prisma.deadline.findMany({
      where: { status: { in: ['open', 'missed'] }, metAt: null },
      select: { id: true },
      orderBy: { dueAt: 'asc' },
      take: this.batchSize,
    });
    for (const { id } of active) {
      await this.guard(id, report, async (ctx, db) => {
        const sent = await this.sendDue(ctx, db, id);
        report.reminders += sent.reminders;
        report.escalations += sent.escalations;
      });
    }
    return report;
  }

  private async guard(
    id: string,
    report: TickReport,
    fn: (ctx: RequestContext & { tx: TxClient }, db: Db) => Promise<void>,
  ): Promise<void> {
    try {
      await this.prisma.$transaction(async (db) => {
        const ctx: RequestContext & { tx: TxClient } = {
          actor: systemActor(),
          locale: 'fr',
          correlationId: `deadlines-tick-${this.clock.now().toISOString()}`,
          tx: db as unknown as TxClient,
        };
        await fn(ctx, db);
      });
    } catch (error) {
      report.failures += 1;
      this.onError(id, error);
    }
  }

  private async markMissed(
    ctx: RequestContext & { tx: TxClient },
    db: Db,
    id: string,
  ): Promise<boolean> {
    const row = await lockDeadline(db, id);
    const now = this.clock.now();
    if (row.status !== 'open' || row.dueAt.getTime() >= now.getTime()) return false;
    const late = Math.max(1, Math.ceil((now.getTime() - row.dueAt.getTime()) / 60_000));
    const updated = await db.deadline.update({
      where: { id },
      data: { status: 'missed', lateByMinutes: late },
    });
    await this.audit.record(ctx, {
      action: 'status_change',
      entity: deadlineEntity(id),
      before: { status: row.status },
      after: { status: 'missed', lateByMinutes: late },
      reason: 'deadline_missed',
    });
    await this.bus.publish(ctx, DEADLINE_EVENTS.missed, outcomePayload(updated));
    return true;
  }

  private async sendDue(
    ctx: RequestContext & { tx: TxClient },
    db: Db,
    id: string,
  ): Promise<{ reminders: number; escalations: number }> {
    const out = { reminders: 0, escalations: 0 };
    const row = await lockDeadline(db, id);
    if (!(row.status === 'open' || row.status === 'missed') || row.metAt) return out;
    const now = this.clock.now().getTime();
    const plan = readSnapshot(row.ruleSnapshot).plan;
    const sent = await db.deadlineReminder.findMany({
      where: { deadlineId: id },
      select: { kind: true, offsetLabel: true },
    });
    const done = new Set(sent.map((s) => `${s.kind}|${s.offsetLabel}`));
    const owner = { userId: row.ownerUserId, role: row.ownerRole };

    if (row.status === 'open') {
      for (const r of plan.reminders) {
        if (Date.parse(r.at) > now || done.has(`reminder|${r.label}`)) continue;
        await this.deliver(ctx, db, row, {
          kind: 'reminder',
          label: r.label,
          to: substituteOwner(r.to, owner),
        });
        done.add(`reminder|${r.label}`);
        await this.bus.publish(ctx, DEADLINE_EVENTS.reminderSent, {
          deadlineId: row.id as UUID,
          offsetLabel: r.label,
        });
        out.reminders += 1;
      }
    }

    let level = row.escalationLevel;
    for (const e of [...plan.escalations].sort((a, b) => a.level - b.level)) {
      if (e.level <= level || Date.parse(e.at) > now) continue;
      const to = substituteOwner(e.to, owner);
      if (e.recipientsSetting) {
        const extra = await new PrismaSettingsReader(db).get(e.recipientsSetting, []);
        for (const userId of uuidsOf(extra)) to.push({ userId });
      }
      await this.deliver(ctx, db, row, {
        kind: 'escalation',
        label: `N${e.level}`,
        level: e.level,
        to,
      });
      level = e.level;
      await db.deadline.update({ where: { id }, data: { escalationLevel: level } });
      await this.audit.record(ctx, {
        action: 'update',
        entity: deadlineEntity(id),
        before: { escalationLevel: row.escalationLevel },
        after: { escalationLevel: level },
        reason: `deadline_escalation_level_${level}`,
      });
      await this.bus.publish(ctx, DEADLINE_EVENTS.escalated, {
        deadlineId: row.id as UUID,
        level,
      });
      out.escalations += 1;
    }
    return out;
  }

  private async deliver(
    ctx: RequestContext & { tx: TxClient },
    db: Db,
    row: DeadlineRow,
    alert: Pick<DeadlineAlert, 'kind' | 'label' | 'level'> & { to: ResolvedRecipient[] },
  ): Promise<void> {
    const snapshot = readSnapshot(row.ruleSnapshot);
    const view = toDeadlineView(row);
    const { recipientUserIds } = await this.dispatcher.dispatch(ctx, {
      ...alert,
      deadline: { ...view, module: view.entity.module, titleKey: snapshot.rule.titleKey },
      dueAt: view.dueAt,
    });
    await db.deadlineReminder.create({
      data: {
        deadlineId: row.id,
        kind: alert.kind,
        offsetLabel: alert.label,
        sentAt: this.clock.now(),
        recipients: recipientUserIds,
      },
    });
  }
}
