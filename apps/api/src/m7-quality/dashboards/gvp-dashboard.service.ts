/**
 * Tableau de préparation à l'inspection GUI-0063 (M7-23, spec §9 ; REQ-M7-032).
 *
 * Projection en lecture, sans PII : les indicateurs de délais viennent des échéances de M0
 * (`DeadlineService.query` : respectées à temps / échues) par module, les autres des
 * enregistrements de M7 (PNF, formation, ententes, systèmes, restaurations, continuité, revues
 * de piste d'audit, demandes de l'inspecteur). Chaque indicateur porte un seuil d'alerte et le
 * risque potentiel indicatif (1, 2 ou 3) si l'écart persiste — **indicatif ; ne prédit pas la
 * cote de Santé Canada**. `asOf` rend le calcul reproductible.
 *
 * @packageDocumentation
 */
import type { DeadlineView, IsoInstant, ModuleCode, RequestContext } from '@biovigil/contracts';
import { m7GvpDashboardQuerySchema } from '@biovigil/contracts/m7';
import { iso, parseM7Input, type M7Platform } from '../common/platform.js';
import type { PersonnelService } from '../personnel/personnel.service.js';
import type { M7Store } from '../store/store.js';

/** Indicateur GUI-0063. */
export interface GvpIndicator {
  code: string;
  category: string;
  numerator: number;
  denominator: number;
  rate: number | null;
  /** Vrai si le seuil d'alerte est atteint (§9). */
  alert: boolean;
  /** Risque potentiel indicatif si l'écart persiste (GUI-0063). */
  potentialRisk: 1 | 2 | 3;
}

/** Familles de PNF de la PV obligatoires (§10.2, indicateur « Procédures »). */
const PV_SOP_FAMILIES = new Set(['PV']);

const rate = (n: number, d: number) => (d === 0 ? null : n / d);

/** Service du tableau GVP. */
export class GvpDashboardService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly personnel: PersonnelService,
  ) {}

  /** Échéances d'un module échues dans la période (respectées à temps / total). */
  private async deadlines(
    ctx: RequestContext,
    module: ModuleCode,
    from: Date,
    to: Date,
  ): Promise<DeadlineView[]> {
    const out: DeadlineView[] = [];
    let cursor: string | undefined;
    try {
      for (let i = 0; i < 50; i++) {
        const page = await this.p.deadlines.query(
          ctx,
          { module, status: ['met', 'missed'] },
          { limit: 200, ...(cursor ? { cursor } : {}) },
        );
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
    } catch {
      return [];
    }
    return out.filter((d) => {
      const due = new Date(d.dueAt).getTime();
      return due >= from.getTime() && due <= to.getTime();
    });
  }

  private timeliness(
    code: string,
    category: string,
    ds: DeadlineView[],
    risk: 1 | 2 | 3,
  ): GvpIndicator {
    const onTime = ds.filter((d) => d.status === 'met' && !d.lateByMinutes).length;
    const r = rate(onTime, ds.length);
    return {
      code,
      category,
      numerator: onTime,
      denominator: ds.length,
      rate: r,
      alert: r !== null && r < 1,
      potentialRisk: risk,
    };
  }

  /** `GET /dashboards/gvp`. */
  async gvp(ctx: RequestContext, raw: unknown) {
    const q = parseM7Input(m7GvpDashboardQuerySchema, raw);
    await this.p.authz.assert(ctx, 'm7.gvp_dashboard.read');
    const asOf = q.asOf ? new Date(q.asOf) : this.p.clock.now();
    const from = new Date(`${q.from}T00:00:00Z`);
    const to = new Date(Math.min(new Date(`${q.to}T23:59:59Z`).getTime(), asOf.getTime()));
    const ind: GvpIndicator[] = [];
    ind.push(
      this.timeliness(
        'icsr_on_time',
        'adverse_reaction_reporting',
        await this.deadlines(ctx, 'm1', from, to),
        3,
      ),
    );
    ind.push(
      this.timeliness(
        'asr_on_time',
        'asr_case_reports',
        await this.deadlines(ctx, 'm2', from, to),
        3,
      ),
    );
    ind.push(
      this.timeliness(
        'literature_on_time',
        'signal_management',
        await this.deadlines(ctx, 'm3', from, to),
        2,
      ),
    );
    ind.push(
      this.timeliness(
        'labelling_on_time',
        'foreign_actions_labelling',
        await this.deadlines(ctx, 'm5', from, to),
        1,
      ),
    );

    const sops = (await this.store.list<{ family: string; status: string }>('m7Sop')).filter((s) =>
      PV_SOP_FAMILIES.has(s.family),
    );
    const eff = sops.filter((s) => s.status === 'effective').length;
    ind.push({
      code: 'pv_sops_effective',
      category: 'procedures',
      numerator: eff,
      denominator: sops.length,
      rate: rate(eff, sops.length),
      alert: eff < sops.length || sops.length === 0,
      potentialRisk: eff === 0 ? 2 : 3,
    });

    const asg = (
      await this.store.list<{ dueAt: Date; completedAt: Date | null; status: string }>(
        'm7TrainingAssignment',
      )
    ).filter((a) => a.dueAt.getTime() <= to.getTime() && a.status !== 'waived');
    const before = asg.filter(
      (a) => a.completedAt && a.completedAt.getTime() <= a.dueAt.getTime(),
    ).length;
    const key = await this.personnel.keyDesignations();
    ind.push({
      code: 'training_before_effective',
      category: 'pv_system_training',
      numerator: before,
      denominator: asg.length,
      rate: rate(before, asg.length),
      alert: before < asg.length || key.missing.length > 0,
      potentialRisk: key.missing.length > 0 ? 2 : 3,
    });

    const sup = (
      await this.store.list<{
        serviceType: string;
        qualificationStatus: string;
        nextReviewAt: Date | null;
      }>('m7Supplier')
    ).filter((s) => s.serviceType === 'pv_vendor' || s.serviceType === 'licensor');
    const inForce = sup.filter(
      (s) => s.qualificationStatus === 'qualified' && (!s.nextReviewAt || s.nextReviewAt >= asOf),
    ).length;
    ind.push({
      code: 'pv_agreements_in_force',
      category: 'pv_system_agreements',
      numerator: inForce,
      denominator: sup.length,
      rate: rate(inForce, sup.length),
      alert: inForce < sup.length,
      potentialRisk: inForce === 0 && sup.length > 0 ? 2 : 3,
    });

    const sys = (
      await this.store.list<{ gxpImpact: boolean; validationStatus: string }>(
        'm7SystemInventoryItem',
      )
    ).filter((s) => s.gxpImpact);
    const validated = sys.filter((s) => s.validationStatus === 'validated').length;
    const restores = await this.store.list<{ performedAt: Date; integrityOk: boolean }>(
      'm7BackupRestoreTest',
    );
    const lastRestore = restores
      .filter((r) => r.integrityOk && r.performedAt <= asOf)
      .sort((a, b) => b.performedAt.getTime() - a.performedAt.getTime())[0];
    const restoreOverdue =
      !lastRestore || asOf.getTime() - lastRestore.performedAt.getTime() > 90 * 86_400_000;
    ind.push({
      code: 'gxp_systems_validated',
      category: 'pv_system_computerized',
      numerator: validated,
      denominator: sys.length,
      rate: rate(validated, sys.length),
      alert: validated < sys.length || restoreOverdue,
      potentialRisk: validated < sys.length ? 2 : 3,
    });
    ind.push({
      code: 'quarterly_restore_test',
      category: 'pv_system_computerized',
      numerator: restoreOverdue ? 0 : 1,
      denominator: 1,
      rate: restoreOverdue ? 0 : 1,
      alert: restoreOverdue,
      potentialRisk: 3,
    });

    const tests = await this.store.list<{ performedAt: Date; result: string }>('m7ContinuityTest');
    const tested = tests.some(
      (t) => t.result !== 'fail' && asOf.getTime() - t.performedAt.getTime() <= 365 * 86_400_000,
    );
    ind.push({
      code: 'continuity_tested_yearly',
      category: 'pv_system_continuity',
      numerator: tested ? 1 : 0,
      denominator: 1,
      rate: tested ? 1 : 0,
      alert: !tested,
      potentialRisk: 3,
    });

    const atr = (
      await this.store.list<{ reviewedAt: Date; hashChainOk: boolean }>('m7AuditTrailReview')
    ).filter((r) => r.reviewedAt >= from && r.reviewedAt <= to);
    const intact = atr.filter((r) => r.hashChainOk).length;
    ind.push({
      code: 'audit_trail_reviews_intact',
      category: 'records',
      numerator: intact,
      denominator: atr.length,
      rate: rate(intact, atr.length),
      alert: atr.length === 0 || intact < atr.length,
      potentialRisk: intact < atr.length ? 1 : 2,
    });
    const reqs = (
      await this.store.list<{ requestedAt: Date; dueAt: Date; providedAt: Date | null }>(
        'm7InspectorRequest',
      )
    ).filter((r) => r.requestedAt >= from && r.requestedAt <= to);
    const served = reqs.filter((r) => r.providedAt && r.providedAt <= r.dueAt).length;
    ind.push({
      code: 'inspector_requests_72h',
      category: 'records',
      numerator: served,
      denominator: reqs.length,
      rate: rate(served, reqs.length),
      alert: served < reqs.length,
      potentialRisk: 2,
    });

    return {
      from: q.from,
      to: q.to,
      asOf: iso(asOf) as IsoInstant,
      disclaimerKey: 'm7.gvp.indicative_only',
      indicators: ind,
    };
  }
}
