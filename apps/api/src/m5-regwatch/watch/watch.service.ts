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
  m5AlertListQuerySchema,
  m5AlertTriageBodySchema,
  m5WatchlistEntryBodySchema,
  m5WatchlistPatchBodySchema,
  m5WatchProductsQuerySchema,
  regwatchAlertTriaged,
} from '@biovigil/contracts/m5';
import { dateToDay, torontoDay } from '../common/dates.js';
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
import type {
  AlertRow,
  ExternalDrugProductRow,
  M5Store,
  WatchlistEntryRow,
} from '../store/store.js';

/** Vue d'une entrée de veille (contrat `m5WatchlistEntrySchema`). */
export function watchEntryView(w: WatchlistEntryRow) {
  return {
    id: w.id,
    kind: w.kind,
    value: w.value,
    label: w.label,
    productId: w.productId,
    substanceId: w.substanceId,
    role: w.role,
    sourceCodes: w.sourceCodes,
    active: w.active,
  };
}

/** Vue d'un produit observé (contrat `m5ExternalProductSchema`). */
export function externalProductView(e: ExternalDrugProductRow) {
  return {
    drugCode: e.drugCode,
    din: e.din,
    brandName: e.brandName,
    companyName: e.companyName,
    status: e.status,
    statusDate: e.statusDate ? dateToDay(e.statusDate) : null,
    schedules: e.schedules,
    ingredients: (
      (e.ingredients as { name?: string; strength?: string; unit?: string }[]) ?? []
    ).map((i) => ({
      name: String(i.name ?? ''),
      ...(i.strength ? { strength: String(i.strength) } : {}),
      ...(i.unit ? { unit: String(i.unit) } : {}),
    })),
    lastSeenAt: e.lastSeenAt.toISOString(),
  };
}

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

  async listEntries(ctx: RequestContext) {
    await read(this.p, ctx, 'm5.watch.read');
    const rows = (await this.store.watchlist.list()).sort(
      (a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label),
    );
    return rows.map(watchEntryView);
  }

  async patchEntry(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5WatchlistPatchBodySchema, body);
    const entity = m5Ref('watchlist_entry', id);
    return write(this.p, ctx, 'm5.watchlist.manage', { entity }, async (tctx) => {
      const w = await this.store.watchlist.get(id);
      if (!w) fail('NOT_FOUND', 'watchlist_entry_not_found', { id });
      const next: WatchlistEntryRow = {
        ...w,
        ...(b.label !== undefined ? { label: b.label } : {}),
        ...(b.role !== undefined ? { role: b.role } : {}),
        ...(b.sourceCodes !== undefined ? { sourceCodes: b.sourceCodes } : {}),
        ...(b.active !== undefined ? { active: b.active } : {}),
      };
      await this.store.watchlist.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { role: w.role, active: w.active },
        after: { role: next.role, active: next.active },
      });
      return watchEntryView(next);
    });
  }

  /** Produits observés dans la BDPP (veille par molécule, E7). */
  async products(ctx: RequestContext, query: unknown = {}) {
    const q = parseInput(m5WatchProductsQuerySchema, query);
    await read(this.p, ctx, 'm5.watch.read');
    const ing = q.ingredient?.toLowerCase();
    const company = q.company?.toLowerCase();
    const rows = (await this.store.externalProducts.list())
      .filter((e) => !q.status || e.status === q.status)
      .filter((e) => !company || e.companyName.toLowerCase().includes(company))
      .filter(
        (e) =>
          !ing ||
          ((e.ingredients as { name?: string }[]) ?? []).some((i) =>
            String(i.name ?? '')
              .toLowerCase()
              .includes(ing),
          ),
      )
      .sort((a, b) => a.brandName.localeCompare(b.brandName));
    return { items: rows.map(externalProductView), total: rows.length };
  }

  /** Vue d'une alerte (contrat `m5AlertSchema`), avec l'échéance de tri. */
  async alertView(a: AlertRow) {
    const dl = (await this.p.deadlines.listForEntity(m5Ref('alert', a.id))).find(
      (d) => d.rule === 'M5_ALERT_TRIAGE',
    );
    return {
      id: a.id,
      type: a.type,
      severity: a.severity,
      status: a.status,
      title: a.title,
      summary: a.summary,
      entityType: a.entityType,
      entityId: a.entityId,
      watchlistEntryId: a.watchlistEntryId,
      productId: a.productId,
      dealId: a.dealId,
      runId: a.runId,
      triagedById: a.triagedById,
      triagedAt: a.triagedAt?.toISOString() ?? null,
      decisionReason: a.decisionReason,
      taskId: a.taskId,
      triageDueAt: dl?.dueAt ?? null,
      createdAt: a.createdAt.toISOString(),
      updatedAt: (a.triagedAt ?? a.createdAt).toISOString(),
    };
  }

  /** `GET /alerts` (filtres validés par le contrat). */
  async alerts(ctx: RequestContext, query: unknown = {}) {
    const q = parseInput(m5AlertListQuerySchema, query);
    const rows = await this.listAlerts(ctx, {
      ...(q.status ? { status: q.status } : {}),
      ...(q.severity ? { severity: q.severity } : {}),
      ...(q.type ? { type: q.type } : {}),
    });
    const items = [];
    for (const a of rows) items.push(await this.alertView(a));
    return { items, total: items.length };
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
      const due = (await this.p.deadlines.listForEntity(entity)).find(
        (d) => d.rule === 'M5_ALERT_TRIAGE' && d.status !== 'met',
      );
      if (due) {
        await this.p.deadlines.markMet(tctx, due.id, {
          kind: 'entity_state',
          ref: `m5:alert:${id}:${next.status}`,
        });
      }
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
