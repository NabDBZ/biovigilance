/**
 * Tâches de fond de M4 exécutées pour le travailleur (file `m4-jobs`, `apps/worker/src/modules/m4.ts`)
 * : le travailleur ordonnance, l'API exécute la logique métier avec ses services (audit, échéances,
 * signatures). Appel par le compte de service de M4 (`m4.job.run`) sur `/api/v1/m4/jobs/...`.
 *
 * Chaque tâche agit sous l'identité du compte de service appelant ; les permissions du domaine
 * nécessaires à **cette** tâche seulement lui sont ajoutées pour l'appel (portée minimale,
 * piste d'audit au nom du compte de service).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { scheduleDeadline } from '../common/deadlines.js';
import { audit, m4Ref, nowIso, write, type M4Platform } from '../common/platform.js';
import type { M4Services } from '../services.js';
import type { M4Store } from '../store/store.js';

/** Permission des appels du travailleur. */
export const M4_JOB_PERMISSION = 'm4.job.run';

/** Contexte de l'appel élargi aux seules permissions de la tâche. */
function jobContext(ctx: RequestContext, permissions: readonly string[]): RequestContext {
  return {
    ...ctx,
    actor: { ...ctx.actor, permissions: new Set([...ctx.actor.permissions, ...permissions]) },
  };
}

/** Service des tâches de fond. */
export class M4JobsService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly s: Pick<M4Services, 'consignees' | 'forecast' | 'monthly'>,
  ) {}

  private async guard(ctx: RequestContext) {
    await this.p.authz.assert(ctx, M4_JOB_PERMISSION);
  }

  // ───────────────────────────── Relances des destinataires ─────────────────────────────

  /** Destinataires avisés sans accusé (identifiants seulement, aucune PII). */
  async pendingConsignees(ctx: RequestContext) {
    await this.guard(ctx);
    return this.s.consignees.pendingConsignees();
  }

  /**
   * Relance d'un destinataire (REQ-M4-009) : compteur et date de la relance, tâche de M0 pour la
   * relance (aucun envoi réel), audit. Idempotent par rang de relance.
   */
  async recordFollowUp(
    ctx: RequestContext,
    input: { recallId: UUID; consigneeId: UUID; at: string; rank?: number },
  ) {
    await this.guard(ctx);
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const c = await this.store.get('m4RecallConsignee', input.consigneeId, tctx);
      if (!c || c.recallId !== input.recallId || c.ackReceivedAt) return { recorded: false };
      if (input.rank !== undefined && c.followUpCount > input.rank) return { recorded: false };
      const before = { followUpCount: c.followUpCount, lastFollowUpAt: c.lastFollowUpAt };
      c.followUpCount += 1;
      c.lastFollowUpAt = input.at;
      await this.store.update(tctx, 'm4RecallConsignee', c);
      const entity = m4Ref('recall_consignee', c.id);
      await this.p.tasks.create(tctx, {
        type: 'm4.recall.follow_up',
        entity,
        titleParams: { rank: c.followUpCount },
        assigneeRole: 'qa',
        priority: 'high',
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        before,
        after: { followUpCount: c.followUpCount, lastFollowUpAt: c.lastFollowUpAt },
        reason: 'relance du destinataire (tâche planifiée)',
      });
      return { recorded: true };
    });
  }

  // ───────────────────────────── Prévision des pénuries ─────────────────────────────

  /** DIN suivis : présentations dont des lots sont importés. */
  async presentations(ctx: RequestContext): Promise<UUID[]> {
    await this.guard(ctx);
    const ids = new Set<UUID>();
    for (const lot of await this.store.find('m4Lot', {})) ids.add(lot.productPresentationId);
    return [...ids].sort();
  }

  /** Couverture d'un DIN ; `signal` vrai si un signal est enregistré. */
  async forecast(ctx: RequestContext, productPresentationId: UUID, today: string) {
    await this.guard(ctx);
    const { signal } = await this.s.forecast.run(ctx, productPresentationId, today);
    return { signal: Boolean(signal) };
  }

  // ───────────────────────────── Rapport mensuel RSD ─────────────────────────────

  /** Installations RSD : licence par défaut et licences vues dans les inventaires. */
  async facilities(ctx: RequestContext): Promise<UUID[]> {
    await this.guard(ctx);
    const ids = new Set<UUID>([this.p.options.defaultFacilityLicenceId]);
    for (const s of await this.store.find('m4InventorySnapshot', {})) {
      if (s.facilityLicenceId) ids.add(s.facilityLicenceId);
    }
    return [...ids].sort();
  }

  /** Programme l'inventaire physique de fin de mois (`M4_RSD_MONTH_END_COUNT`, idempotent). */
  async scheduleMonthEndCount(ctx: RequestContext, facilityLicenceId: UUID, day: string) {
    await this.guard(ctx);
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const d = await scheduleDeadline(
        this.p,
        tctx,
        'M4_RSD_MONTH_END_COUNT',
        m4Ref('rsd_count', facilityLicenceId),
        `${day}T05:00:00.000Z`,
        { ownerRole: 'qp_rsd' },
      );
      return { deadlineId: d.id, dueAt: d.dueAt };
    });
  }

  /**
   * Brouillon du rapport mensuel de la période précédente (le 3) : généré une fois ; un rapport
   * existant n'est jamais régénéré par la tâche.
   */
  async generateDraft(ctx: RequestContext, facilityLicenceId: UUID, period: string) {
    await this.guard(ctx);
    const [existing] = await this.store.find('m4RsdMonthlyReport', { facilityLicenceId, period });
    if (existing) return { generated: false, reportId: existing.id };

    const r = await this.s.monthly.generate(
      jobContext(ctx, ['m4.rsd_monthly_report.generate']),
      period,
      { facilityLicenceId },
    );
    return { generated: true, reportId: r.id, at: nowIso(this.p.clock) };
  }
}
