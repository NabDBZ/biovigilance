/**
 * Liste de veille et triage des alertes (lot M5-26 ; P4, §3.3, §3.4).
 *
 * - Triage (`m5.alert.triage`) : `actionable`, `watch` ou `dismissed` (motif obligatoire) ; une
 *   alerte pertinente peut créer une tâche M0 (`m5.alert_follow_up`).
 * - Une alerte `label_update` triée pertinente ouvre l'échéance `M5_LABEL_SYNC_LICENSOR_30D`
 *   (jour 0 = date de connaissance, c.-à-d. du triage ; REQ-M5-002).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m5AlertTriageBodySchema,
  m5WatchlistEntryBodySchema,
  regwatchAlertTriaged,
} from '@biovigil/contracts/m5';
import { torontoDay } from '../common/dates.js';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { AlertRow, M5Store, WatchlistEntryRow } from '../store/store.js';

/** Service de veille. */
export class WatchService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
  ) {}

  async addEntry(ctx: RequestContext, body: unknown): Promise<WatchlistEntryRow> {
    const b = parseInput(m5WatchlistEntryBodySchema, body) as {
      kind: string;
      value: string;
      label: string;
      role: string;
      productId?: string;
      substanceId?: string;
      sourceCodes?: string[];
    };
    return write(this.p, ctx, 'm5.watchlist.manage', undefined, async (tctx) => {
      const row: WatchlistEntryRow = {
        id: newId(this.p.clock),
        kind: b.kind,
        value: b.value,
        label: b.label,
        productId: b.productId ?? null,
        substanceId: b.substanceId ?? null,
        role: b.role,
        sourceCodes: b.sourceCodes ?? [],
        active: true,
      };
      await this.store.watchlist.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m5Ref('watchlist_entry', row.id),
        after: { kind: row.kind, role: row.role },
      });
      return row;
    });
  }

  async listAlerts(
    ctx: RequestContext,
    filter: Partial<Pick<AlertRow, 'status' | 'severity' | 'type'>> = {},
  ) {
    await read(this.p, ctx, 'm5.watch.read');
    const order = ['critical', 'high', 'medium', 'low', 'info'];
    return (await this.store.alerts.list(filter)).sort(
      (a, b) =>
        order.indexOf(a.severity) - order.indexOf(b.severity) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  /** Triage d'une alerte. */
  async triage(ctx: RequestContext, id: string, body: unknown): Promise<AlertRow> {
    const b = parseInput(m5AlertTriageBodySchema, body) as {
      decision: 'actionable' | 'watch' | 'dismissed';
      reason?: string;
      createTask?: boolean;
    };
    const entity = m5Ref('alert', id);
    return write(this.p, ctx, 'm5.alert.triage', { entity }, async (tctx) => {
      const a = await this.store.alerts.get(id);
      if (!a) fail('NOT_FOUND', 'alert_not_found', { id });
      if (a.status !== 'new') fail('INVALID_STATE', 'alert_already_triaged', { id });
      // `pv_specialist` : alertes de rappel seulement (§4).
      if (
        ctx.actor.roles.length === 1 &&
        ctx.actor.roles[0] === 'pv_specialist' &&
        a.type !== 'recall'
      ) {
        fail('FORBIDDEN', 'triage_recalls_only');
      }
      if (b.decision === 'dismissed' && !b.reason) fail('REASON_REQUIRED', 'reason_required');
      const now = this.p.clock.now();
      const next: AlertRow = {
        ...a,
        status: b.decision,
        triagedById: ctx.actor.id,
        triagedAt: now,
        decisionReason: b.reason ?? null,
      };
      if (b.decision === 'actionable' && b.createTask) {
        const task = await this.p.tasks.create(tctx, {
          type: 'm5.alert_follow_up',
          entity,
          assigneeRole: 'regulatory_affairs',
        });
        next.taskId = task.id;
        next.status = 'task_created';
      }
      await this.store.alerts.save(tctx, next);
      if (a.type === 'label_update' && b.decision === 'actionable') {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M5_LABEL_SYNC_LICENSOR_30D',
          entity,
          day0: torontoDay(now),
          day0Evidence: {
            note: 'Connaissance de la mise à jour des étiquettes du titulaire (alerte triée)',
          },
        });
      }
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { status: a.status },
        after: { status: next.status, decision: b.decision },
        ...(b.reason ? { reason: b.reason } : {}),
      });
      await publish(this.p, tctx, regwatchAlertTriaged, {
        alertId: id as UUID,
        type: a.type,
        severity: a.severity,
        entityRef: { entityType: a.entityType, entityId: a.entityId },
        decision: b.decision,
      });
      return next;
    });
  }
}
