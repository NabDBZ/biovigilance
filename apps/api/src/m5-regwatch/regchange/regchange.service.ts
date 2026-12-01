/**
 * Veille réglementaire : classement, évaluation, plan d'action et clôture (lot M5-27 ; P6, §3.3,
 * §3.5 ; REQ-M5-026).
 *
 * - `screen` (`detected` → `screened`) : score corrigé avec motif (portée, nature, urgence) ;
 *   tâche « Évaluer l'impact » pour `critical`, `high`, `medium` et échéance `M5_REGCHANGE_ASSESS`.
 * - `assess` (`screened`/`assessing` → `assessed`) : domaines, modules, autorisations touchés ;
 *   impact `critical` : signature `reviewed` de `qa` sur l'instantané de l'évaluation.
 * - `plan` (`assessed` → `action_plan`) : tâches du plan (référentiel, gabarit, SOP, module,
 *   commentaires) ; les modules touchés sont informés par `regwatch.regchange.assessed`.
 * - `close` (`action_plan`/`implemented` → `closed`, ou `not_applicable` depuis `screened` avec
 *   motif) : refusée tant qu'une tâche liée reste ouverte dans les files visibles de l'acteur.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m5RegItemActionBodySchema,
  m5RegItemListQuerySchema,
  regwatchRegchangeAssessed,
  regwatchRegchangeClosed,
  regwatchRegchangeScreened,
  type M5ImpactLevel,
} from '@biovigil/contracts/m5';
import { dateToDay, torontoDay } from '../common/dates.js';
import {
  audit,
  fail,
  m5Ref,
  parseInput,
  publish,
  read,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { M5Store, RegulatoryItemRow } from '../store/store.js';
import { impactOf } from './score.js';

type Action = 'screen' | 'assess' | 'plan' | 'close';

const ORDER: M5ImpactLevel[] = ['critical', 'high', 'medium', 'low', 'none', 'unassessed'];

/** Vue (contrat `m5RegulatoryItemSchema`). */
export function regItemView(r: RegulatoryItemRow) {
  return {
    id: r.id,
    sourceId: r.sourceId,
    externalId: r.externalId,
    title: r.title,
    url: r.url,
    jurisdiction: r.jurisdiction,
    docKind: r.docKind,
    publishedAt: r.publishedAt?.toISOString() ?? null,
    effectiveDate: r.effectiveDate ? dateToDay(r.effectiveDate) : null,
    commentDeadline: r.commentDeadline ? dateToDay(r.commentDeadline) : null,
    detectedAt: r.detectedAt.toISOString(),
    matchedKeywords: r.matchedKeywords,
    scope: r.scope,
    nature: r.nature,
    urgency: r.urgency,
    score: r.score,
    impact: r.impact,
    impactRationale: r.impactRationale,
    affectedAreas: r.affectedAreas,
    affectedModules: r.affectedModules,
    affectedAuthorizationIds: r.affectedAuthorizationIds,
    status: r.status,
    assessedById: r.assessedById,
    assessedAt: r.assessedAt?.toISOString() ?? null,
    reviewDocVersionId: r.reviewDocVersionId,
  };
}

/** Service de la veille réglementaire. */
export class RegchangeService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
  ) {}

  private async require(id: string): Promise<RegulatoryItemRow> {
    const r = await this.store.regulatoryItems.get(id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'regulatory_item_not_found', { id });
    return r;
  }

  /** Liste triée par score (puis impact, détection). */
  async list(ctx: RequestContext, query: unknown = {}) {
    const q = parseInput(m5RegItemListQuerySchema, query);
    await read(this.p, ctx, 'm5.watch.read');
    let sourceId: string | undefined;
    if (q.source) sourceId = (await this.store.sources.list({ code: q.source }))[0]?.id ?? '-';
    const rows = (await this.store.regulatoryItems.list())
      .filter((r) => !r.deletedAt)
      .filter((r) => !q.impact || r.impact === q.impact)
      .filter((r) => !q.status || r.status === q.status)
      .filter((r) => !q.jurisdiction || r.jurisdiction === q.jurisdiction)
      .filter((r) => !sourceId || r.sourceId === sourceId)
      .sort(
        (a, b) =>
          (b.score ?? -1) - (a.score ?? -1) ||
          ORDER.indexOf(a.impact as M5ImpactLevel) - ORDER.indexOf(b.impact as M5ImpactLevel) ||
          b.detectedAt.getTime() - a.detectedAt.getTime(),
      );
    return { items: rows.map(regItemView), total: rows.length };
  }

  async get(ctx: RequestContext, id: string) {
    await read(this.p, ctx, 'm5.watch.read');
    return regItemView(await this.require(id));
  }

  /** Instantané signé de l'évaluation (sans PII). */
  private snapshot(r: RegulatoryItemRow): JsonValue {
    return {
      itemId: r.id,
      title: r.title,
      scope: r.scope,
      nature: r.nature,
      urgency: r.urgency,
      score: r.score,
      impact: r.impact,
      affectedAreas: r.affectedAreas,
      affectedModules: r.affectedModules,
      affectedAuthorizationIds: r.affectedAuthorizationIds,
    };
  }

  /** Défi de signature `reviewed` (QA) de l'évaluation d'un impact `critical`. */
  async reviewChallenge(ctx: RequestContext, id: string, body: unknown = {}) {
    const r = this.withCorrections(
      await this.require(id),
      parseInput(m5RegItemActionBodySchema, body),
    );
    await this.p.authz.assert(ctx, 'm5.regchange.review_critical');
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m5Ref('regulatory_item', id),
        snapshot: this.snapshot(r),
      },
      meaning: 'reviewed',
    });
  }

  private withCorrections(
    r: RegulatoryItemRow,
    b: ReturnType<typeof m5RegItemActionBodySchema.parse>,
  ): RegulatoryItemRow {
    const scope = b.scope ?? r.scope ?? 0;
    const nature = b.nature ?? r.nature ?? 0;
    const urgency = b.urgency ?? r.urgency ?? 0;
    const score = scope === 0 ? 0 : scope + nature + urgency;
    return {
      ...r,
      scope,
      nature,
      urgency,
      score,
      impact: impactOf(score),
      ...(b.impactRationale ? { impactRationale: b.impactRationale } : {}),
      ...(b.affectedAreas ? { affectedAreas: b.affectedAreas } : {}),
      ...(b.affectedModules ? { affectedModules: b.affectedModules } : {}),
      ...(b.affectedAuthorizationIds
        ? { affectedAuthorizationIds: b.affectedAuthorizationIds }
        : {}),
    };
  }

  private payload(r: RegulatoryItemRow) {
    return {
      itemId: r.id as UUID,
      impact: r.impact as M5ImpactLevel,
      affectedModules: r.affectedModules as never[],
      ...(r.effectiveDate ? { effectiveDate: dateToDay(r.effectiveDate) } : {}),
      ...(r.commentDeadline ? { commentDeadline: dateToDay(r.commentDeadline) } : {}),
    };
  }

  private async linkTask(
    tctx: TxRequestContext,
    r: RegulatoryItemRow,
    kind: string,
    role?: string,
  ) {
    const task = await this.p.tasks.create(tctx, {
      type: 'm5.regchange_assess',
      entity: m5Ref('regulatory_item', r.id),
      titleParams: { kind, title: r.title.slice(0, 120) },
      assigneeRole: role ?? 'regulatory_affairs',
    });
    await this.store.regulatoryItemTasks.save(tctx, { regulatoryItemId: r.id, taskId: task.id });
  }

  /** Action du flux (§3.3). */
  async act(ctx: RequestContext, id: string, action: Action, body: unknown) {
    const b = parseInput(m5RegItemActionBodySchema, body);
    const entity = m5Ref('regulatory_item', id);
    const scoreChanged = b.scope !== undefined || b.nature !== undefined || b.urgency !== undefined;
    if (scoreChanged && !b.reason) fail('REASON_REQUIRED', 'reason_required');
    // Vérifications hors transaction (tâches visibles de l'acteur).
    if (action === 'close') {
      const links = await this.store.regulatoryItemTasks.list({ regulatoryItemId: id });
      if (links.length) {
        const open = await this.p.tasks.myQueue(ctx, {
          includeRoleQueues: true,
          status: ['open', 'in_progress', 'blocked'],
        });
        const ids = new Set(open.items.map((t) => t.id));
        if (links.some((l) => ids.has(l.taskId as UUID))) fail('INVALID_STATE', 'tasks_open');
      }
    }
    return write(this.p, ctx, 'm5.regchange.assess', { entity }, async (tctx) => {
      const r = await this.require(id);
      const now = this.p.clock.now();
      let next = this.withCorrections(r, b);
      if (action === 'screen') {
        if (r.status !== 'detected') fail('INVALID_STATE', 'regchange_not_detected', { id });
        next = { ...next, status: 'screened' };
        if (['critical', 'high', 'medium'].includes(next.impact)) {
          await this.linkTask(tctx, next, 'assess_impact');
          await this.p.deadlines.schedule(tctx, {
            rule: 'M5_REGCHANGE_ASSESS',
            entity,
            day0: torontoDay(now),
            day0Evidence: { note: `Présélection (${next.impact})` },
          });
        }
      } else if (action === 'assess') {
        if (!['screened', 'assessing'].includes(r.status))
          fail('INVALID_STATE', 'regchange_not_screened', { id });
        if (next.impact === 'critical') {
          if (!b.esign) fail('VALIDATION', 'esign_required');
          await this.p.authz.assert(ctx, 'm5.regchange.review_critical');
          await this.p.esign.sign(tctx, b.esign);
        }
        next = { ...next, status: 'assessed', assessedById: ctx.actor.id, assessedAt: now };
      } else if (action === 'plan') {
        if (r.status !== 'assessed') fail('INVALID_STATE', 'regchange_not_assessed', { id });
        for (const t of b.tasks ?? []) await this.linkTask(tctx, next, t.kind, t.assigneeRole);
        if (next.commentDeadline && !(b.tasks ?? []).some((t) => t.kind === 'prepare_comments')) {
          await this.linkTask(tctx, next, 'prepare_comments');
        }
        next = { ...next, status: 'action_plan' };
      } else {
        if (r.status === 'screened' || r.status === 'detected') {
          if (!b.reason) fail('REASON_REQUIRED', 'reason_required');
          next = { ...next, status: 'not_applicable' };
        } else if (['action_plan', 'implemented', 'assessed'].includes(r.status)) {
          next = { ...next, status: 'closed' };
        } else {
          fail('INVALID_STATE', 'regchange_not_closable', { id, status: r.status });
        }
      }
      await this.store.regulatoryItems.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { status: r.status, score: r.score, impact: r.impact },
        after: { status: next.status, score: next.score, impact: next.impact },
        ...(b.reason ? { reason: b.reason } : {}),
      });
      if (action === 'screen') {
        await publish(this.p, tctx, regwatchRegchangeScreened, {
          itemId: id as UUID,
          occurredAt: now.toISOString(),
          actorId: ctx.actor.id,
        });
      } else if (action === 'assess') {
        await publish(this.p, tctx, regwatchRegchangeAssessed, this.payload(next));
      } else if (action === 'close') {
        await publish(this.p, tctx, regwatchRegchangeClosed, this.payload(next));
      }
      return regItemView(next);
    });
  }
}
