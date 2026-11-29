/**
 * Indicateurs de M5 (lot M5-31 ; §9) et tableau de bord des homologations (E1, `GET /dashboard`).
 *
 * Les indicateurs sont calculés à un instant `asOf` reproductible et figés en `M5KpiSnapshot`
 * (P8-1). Les indicateurs financiers (frais, VAN : **estimations**) sont réservés à
 * `m5.deal.financials` ; `executive_reader` voit les indicateurs non financiers du tableau de bord.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext } from '@biovigil/contracts';
import type { M5AuthSubtype, M5Scenario } from '@biovigil/contracts/m5';
import { addDays, addMonths, dateToDay, modelMonthIndex, torontoDay } from '../common/dates.js';
import { newId, read, type M5Platform } from '../common/platform.js';
import type { AuthorizationService } from '../authorizations/authorization.service.js';
import type { MilestoneService } from '../milestones/milestone.service.js';
import type { NpvOutputs, NpvService } from '../npv/npv.service.js';
import type { KpiSnapshotRow, M5Store } from '../store/store.js';

/** Valeur d'indicateur. */
export interface KpiValue {
  code: string;
  value: number;
  unit: string;
  financial: boolean;
  details?: Record<string, number | string | null>;
}

const IN_REVIEW = ['submitted', 'screening', 'in_review', 'clock_stopped'];

/** Colonnes de la matrice du tableau de bord (E1). */
export const DASHBOARD_SUBTYPES: readonly M5AuthSubtype[] = [
  'admin_submission_loa',
  'ands',
  'market_notification',
  'right_to_sell',
  'ramq_listing',
  'pcpa_tpf',
  'inesss_evaluation',
  'del_amendment',
  'sterile_activity_notice',
];

/** Service des indicateurs. */
export class KpiService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly authorizations: AuthorizationService,
    private readonly milestones: MilestoneService,
    private readonly npv: NpvService,
  ) {}

  /** Calcule les indicateurs à `asOf` (sans écriture). */
  async compute(asOf: Date, scenario: M5Scenario = 'D'): Promise<KpiValue[]> {
    const today = torontoDay(asOf);
    const out: KpiValue[] = [];
    const push = (
      code: string,
      value: number,
      unit: string,
      financial = false,
      details?: KpiValue['details'],
    ) => out.push({ code, value, unit, financial, ...(details ? { details } : {}) });

    // Jalons
    const b = await this.milestones.currentBaseline(scenario);
    const ms = b ? await this.milestones.milestonesOf(b.id) : [];
    const done = ms.filter((m) => m.actualEndDate);
    const onTime = done.filter((m) => (m.actualEndDate as Date) <= m.baseEndDate);
    push(
      'MS_ON_TIME_PCT',
      done.length ? Math.round((onTime.length / done.length) * 1000) / 10 : 100,
      '%',
    );
    const waves = ms.filter((m) => m.wave);
    const cp: Record<string, number> = {};
    const fs: Record<string, number> = {};
    for (const m of waves) {
      const cur = m.actualEndDate ?? m.forecastEndDate ?? m.baseEndDate;
      cp[m.wave as string] = Math.round((cur.getTime() - m.baseEndDate.getTime()) / 86_400_000);
      fs[m.wave as string] = modelMonthIndex(dateToDay(cur));
    }
    push('CP_VARIANCE_DAYS', Math.max(0, ...Object.values(cp)), 'days', false, cp);
    const firstShips = Object.values(fs);
    push(
      'FIRST_SHIP_FORECAST',
      firstShips.length ? Math.min(...firstShips) : 0,
      'model_month',
      false,
      fs,
    );

    // Autorisations
    const auths = (await this.store.authorizations.list()).filter((a) => !a.deletedAt);
    push('AUTH_IN_REVIEW', auths.filter((a) => IN_REVIEW.includes(a.status)).length, 'count');
    let exceeded = 0;
    let daysOver = 0;
    for (const a of auths) {
      if (a.decisionAt) continue;
      const due = await this.authorizations.standardDueAt(a);
      if (due && due < asOf) {
        exceeded += 1;
        daysOver += Math.round((asOf.getTime() - due.getTime()) / 86_400_000);
      }
    }
    push('AUTH_STD_EXCEEDED', exceeded, 'count', false, { daysOver });
    const horizon = addMonths(today, 12);
    const committed = auths
      .filter((a) => a.feeExpectedCad !== null && !a.feePaidAt)
      .filter((a) => {
        const d = a.submittedAt ?? a.plannedSubmissionAt;
        return !d || torontoDay(d) <= horizon;
      })
      .reduce((s, a) => s + (a.feeExpectedCad ?? 0), 0);
    push('FEES_COMMITTED_12M', Math.round(committed * 100) / 100, 'CAD', true);
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const paid = auths
      .filter((a) => a.feePaidAt && torontoDay(a.feePaidAt) >= yearStart)
      .reduce((s, a) => s + (a.feeInvoicedCad ?? a.feeExpectedCad ?? 0), 0);
    push('FEES_PAID_YTD', Math.round(paid * 100) / 100, 'CAD', true);
    push('FEE_CREDITS_OBTAINED', auths.filter((a) => a.feeCreditApplied).length, 'count', true);

    // Concédants, alertes, questions
    const deals = (await this.store.deals.list()).filter((d) => !d.deletedAt);
    const byStage: Record<string, number> = {};
    for (const d of deals) byStage[d.stage] = (byStage[d.stage] ?? 0) + 1;
    push('DEALS_BY_STAGE', deals.length, 'count', false, byStage);
    push('DEALS_SIGNED_VS_TARGET', deals.filter((d) => d.agreementSignedAt).length, 'count');
    const alerts = (await this.store.alerts.list()).filter(
      (a) => !['dismissed', 'closed'].includes(a.status),
    );
    const bySev: Record<string, number> = {};
    for (const a of alerts) bySev[a.severity] = (bySev[a.severity] ?? 0) + 1;
    push('ALERTS_OPEN_BY_SEVERITY', alerts.length, 'count', false, bySev);
    const sources = await this.store.sources.list();
    const healthy = sources.filter((s) => s.enabled && s.consecutiveFailures === 0).length;
    const enabled = sources.filter((s) => s.enabled).length;
    push(
      'CONNECTORS_HEALTHY_PCT',
      enabled ? Math.round((healthy / enabled) * 1000) / 10 : 100,
      '%',
    );
    const regs = (await this.store.regulatoryItems.list()).filter(
      (r) =>
        !r.deletedAt &&
        ['critical', 'high'].includes(r.impact) &&
        !['closed', 'not_applicable'].includes(r.status),
    );
    push('REGCHANGES_OPEN_CRITICAL_HIGH', regs.length, 'count');
    const qs = (await this.store.authorityQuestions.list()).filter(
      (q) => q.status !== 'closed' && q.status !== 'answered',
    );
    push('QUESTIONS_OPEN', qs.length, 'count');

    // VAN (estimations)
    const runs = await this.store.npvRuns.list();
    const ref = runs
      .filter((r) => r.isReference)
      .sort((a, c) => c.createdAt.getTime() - a.createdAt.getTime())[0];
    const cur = (await this.npv.latest()) ?? ref;
    if (ref && cur) {
      push('NPV_BASE_REF', ref.baseNpv, 'MCAD', true);
      push('NPV_BASE_CURRENT', cur.baseNpv, 'MCAD', true);
      push('NPV_DELTA', cur.deltaVsReference, 'MCAD', true);
      push(
        'NPV_PER_MONTH_DELAY',
        (cur.outputs as unknown as NpvOutputs).npvPerMonthDelay ?? 0,
        'MCAD',
        true,
      );
    }
    return out;
  }

  /** Fige les indicateurs (P8-1). */
  async snapshot(
    tctx: TxRequestContext,
    takenAt: Date,
    scenario: M5Scenario = 'D',
  ): Promise<KpiSnapshotRow[]> {
    const rows: KpiSnapshotRow[] = [];
    for (const k of await this.compute(takenAt, scenario)) {
      const existing = (await this.store.kpiSnapshots.list({ takenAt, kpiCode: k.code }))[0];
      if (existing) {
        rows.push(existing);
        continue;
      }
      const row: KpiSnapshotRow = {
        id: newId(this.p.clock),
        takenAt,
        kpiCode: k.code,
        value: k.value,
        unit: k.unit,
        details: k.details ?? null,
      };
      await this.store.kpiSnapshots.save(tctx, row);
      rows.push(row);
    }
    return rows;
  }

  private async canSeeFinancials(ctx: RequestContext): Promise<boolean> {
    try {
      await this.p.authz.assert(ctx, 'm5.deal.financials');
      return true;
    } catch {
      return false;
    }
  }

  /** `GET /kpis` : séries des instantanés entre deux dates (financières si permises). */
  async series(ctx: RequestContext, q: { from: string; to: string }) {
    await read(this.p, ctx, 'm5.dashboard.read');
    const fin = await this.canSeeFinancials(ctx);
    const FIN = new Set([
      'FEES_COMMITTED_12M',
      'FEES_PAID_YTD',
      'FEE_CREDITS_OBTAINED',
      'NPV_BASE_REF',
      'NPV_BASE_CURRENT',
      'NPV_DELTA',
      'NPV_PER_MONTH_DELAY',
    ]);
    const rows = (await this.store.kpiSnapshots.list()).filter((r) => {
      const d = torontoDay(r.takenAt);
      return d >= q.from && d <= q.to && (fin || !FIN.has(r.kpiCode));
    });
    const by = new Map<string, KpiSnapshotRow[]>();
    for (const r of rows) by.set(r.kpiCode, [...(by.get(r.kpiCode) ?? []), r]);
    return {
      asOf: this.p.clock.now().toISOString(),
      series: [...by.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, pts]) => ({
          kpiCode: code.toLowerCase(),
          unit: pts[0]?.unit ?? '',
          financial: FIN.has(code),
          points: pts
            .sort((a, b) => a.takenAt.getTime() - b.takenAt.getTime())
            .map((p) => ({ at: torontoDay(p.takenAt), value: p.value })),
        })),
    };
  }

  /** `GET /dashboard` (E1) : matrice produits × autorisations, prochains jalons, indicateurs. */
  async dashboard(
    ctx: RequestContext,
    q: { scenario?: M5Scenario; wave?: string; asOf?: string } = {},
  ) {
    await read(this.p, ctx, 'm5.dashboard.read');
    const asOf = q.asOf ? new Date(q.asOf) : this.p.clock.now();
    const auths = (await this.store.authorizations.list()).filter(
      (a) => !a.deletedAt && (!q.scenario || a.scenario === q.scenario),
    );
    const byProduct = new Map<string, Map<M5AuthSubtype, (typeof auths)[number]>>();
    for (const a of auths) {
      for (const pid of await this.authorizations.productIdsOf(a.id)) {
        const m = byProduct.get(pid) ?? new Map();
        if (!m.has(a.subtype)) m.set(a.subtype, a);
        byProduct.set(pid, m);
      }
    }
    const matrix = [...byProduct.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([productId, m]) => ({
        productId,
        cells: DASHBOARD_SUBTYPES.map((subtype) => {
          const a = m.get(subtype);
          return { subtype, authorizationId: a ? a.id : null, status: a ? a.status : null };
        }),
      }));
    const scenario = q.scenario ?? 'D';
    const b = await this.milestones.currentBaseline(scenario);
    const limit = addDays(torontoDay(asOf), 60);
    const ms = b ? await this.milestones.milestonesOf(b.id) : [];
    const nextMilestones = ms
      .filter((m) => !m.actualEndDate && !['cancelled', 'not_applicable'].includes(m.status))
      .filter((m) => !q.wave || m.wave === q.wave)
      .filter((m) => dateToDay(m.forecastEndDate ?? m.baseEndDate) <= limit || m.status === 'late')
      .sort(
        (a, c) =>
          (a.forecastEndDate ?? a.baseEndDate).getTime() -
          (c.forecastEndDate ?? c.baseEndDate).getTime(),
      )
      .slice(0, 20)
      .map((m) => ({
        milestoneId: m.id,
        planCode: m.planCode,
        forecastEndDate: m.forecastEndDate ? dateToDay(m.forecastEndDate) : null,
        status: m.status,
        critical: m.critical,
      }));
    const kpis = (await this.compute(asOf, scenario))
      .filter((k) => !k.financial)
      .map((k) => ({ code: k.code, value: k.value, unit: k.unit }));
    return { asOf: asOf.toISOString(), scenario: q.scenario ?? null, matrix, nextMilestones, kpis };
  }
}
