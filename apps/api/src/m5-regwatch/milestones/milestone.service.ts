/**
 * Jalons : plan de référence, prévision, réel et écart (lot M5-28 ; P2, §3.3, REQ-M5-027).
 *
 * - **Conversion des mois** (P2) : début = jour 0 + mois ; fin = jour 0 + mois − 1 jour ; un
 *   demi-mois ajoute 15 jours (B15, 24,5 → 2028-12-15 ; B06, 16 → 2028-03-31).
 * - **Prévision** (passe avant, du type CPM, dans l'ordre topologique) : prévision = max(prévision
 *   saisie ou fin de référence, fin prévue de chaque prédécesseur + intervalle). L'intervalle est
 *   `lagDays` + l'écart de référence entre le prédécesseur et le jalon (écart à la spec : il
 *   préserve la durée planifiée, sans quoi un retard ne se propagerait pas aux successeurs). Une
 *   date réelle fige le jalon.
 * - **Liaison aux autorisations** (P2-6) : délivrance → date réelle ; dépôt sans décision →
 *   plancher de prévision = dépôt + norme + jours d'arrêt, ou délai réel de Biomed
 *   (`M5Benchmark`) si `M5_FORECAST_USE_BENCHMARK` est actif (défaut : actif).
 * - **Écart** = prévision (ou réel) − référence, en jours civils ; `late` si l'écart est positif et
 *   la référence passée ; `at_risk` si l'écart est positif ou si la norme liée est dépassée.
 * - Tout changement de prévision d'un jalon **critique** émet `homologation.milestone.slipped` ;
 *   l'observateur `onSlipped` (VAN, P6) est appelé après la transaction.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SignatureChallenge,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  homologationBaselineCreated,
  homologationBaselineFrozen,
  homologationMilestoneCompleted,
  homologationMilestoneSlipped,
  m5BaselineFreezeBodySchema,
  m5MilestonePatchBodySchema,
  m5RebaselineBodySchema,
  type M5MilestoneKind,
  type M5MilestoneStatus,
  type M5Scenario,
} from '@biovigil/contracts/m5';
import {
  addDays,
  dateToDay,
  dayToDate,
  diffDays,
  maxDay,
  planMonthToDay,
  torontoDay,
  type IsoDay,
} from '../common/dates.js';
import type { M5Flags } from '../common/flags.js';
import {
  audit,
  canonicalJson,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  sha256Hex,
  toJson,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { AuthorizationService } from '../authorizations/authorization.service.js';
import type {
  BaselineRow,
  M5Store,
  MilestoneDependencyRow,
  MilestoneRow,
  MilestoneSnapshotRow,
} from '../store/store.js';

/** Jalon d'un plan importé (mois depuis le jour 0). */
export interface PlanMilestoneInput {
  planCode: string;
  name: string;
  kind?: M5MilestoneKind;
  phase?: string;
  wave?: string;
  critical?: boolean;
  startMonth?: number;
  endMonth: number;
  endOptMonth?: number;
  endPessMonth?: number;
  /** Prévision initiale (mois). */
  forecastMonth?: number;
  forecastNote?: string;
  dependsOn?: { planCode: string; soft?: boolean; lagDays?: number }[];
  productIds?: string[];
  sourceRef: string;
}

/** Plan importé. */
export interface PlanInput {
  scenario: M5Scenario;
  name: string;
  day0: IsoDay;
  importedFrom?: string;
  milestones: PlanMilestoneInput[];
}

/** Glissement d'un jalon (charge utile de `homologation.milestone.slipped`). */
export interface MilestoneSlip {
  milestoneId: string;
  planCode: string;
  wave: string | null;
  baselineDate: IsoDay;
  oldForecast: IsoDay | null;
  newForecast: IsoDay;
  varianceDays: number;
  critical: boolean;
}

const day = (d: Date | null): IsoDay | null => (d ? dateToDay(d) : null);

/** Service des jalons. */
export class MilestoneService {
  /** Observateurs des glissements (VAN, P6) ; appelés après la transaction. */
  readonly slipObservers: ((ctx: RequestContext, slips: MilestoneSlip[]) => Promise<void>)[] = [];

  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly flags: M5Flags,
    private readonly authorizations: AuthorizationService,
  ) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  async requireBaseline(id: string): Promise<BaselineRow> {
    const b = await this.store.baselines.get(id);
    if (!b) fail('NOT_FOUND', 'baseline_not_found', { id });
    return b;
  }

  async requireMilestone(id: string): Promise<MilestoneRow> {
    const m = await this.store.milestones.get(id);
    if (!m || m.deletedAt) fail('NOT_FOUND', 'milestone_not_found', { id });
    return m;
  }

  baselineView(b: BaselineRow) {
    return {
      id: b.id,
      scenario: b.scenario,
      name: b.name,
      version: b.version,
      status: b.status,
      day0: dateToDay(b.day0),
      importedFrom: b.importedFrom,
      importedSha256: b.importedSha256,
      frozenAt: b.frozenAt ? b.frozenAt.toISOString() : null,
      signatureDocVersionId: b.signatureDocVersionId,
    };
  }

  /** Écart en jours civils (prévision ou réel − référence). */
  static variance(m: MilestoneRow): number {
    const cur = m.actualEndDate ?? m.forecastEndDate ?? m.baseEndDate;
    return diffDays(dateToDay(m.baseEndDate), dateToDay(cur));
  }

  milestoneView(m: MilestoneRow, deps: MilestoneDependencyRow[]) {
    return {
      id: m.id,
      baselineId: m.baselineId,
      planCode: m.planCode,
      kind: m.kind,
      name: m.name,
      phase: m.phase,
      wave: m.wave,
      productIds: m.productIds,
      authorizationDetailId: m.authorizationDetailId,
      critical: m.critical,
      baseStartDate: day(m.baseStartDate),
      baseEndDate: dateToDay(m.baseEndDate),
      forecastEndDate: day(m.forecastEndDate),
      actualStartDate: day(m.actualStartDate),
      actualEndDate: day(m.actualEndDate),
      varianceDays: MilestoneService.variance(m),
      status: m.status,
      dependsOn: deps
        .filter((d) => d.milestoneId === m.id)
        .map((d) => ({ milestoneId: d.dependsOnId, lagDays: d.lagDays, soft: d.soft })),
      sourceRef: m.sourceRef,
    };
  }

  async listBaselines(ctx: RequestContext, scenario?: M5Scenario) {
    await read(this.p, ctx, 'm5.dashboard.read');
    const rows = await this.store.baselines.list(scenario ? { scenario } : undefined);
    return rows
      .sort((a, b) => a.scenario.localeCompare(b.scenario) || a.version - b.version)
      .map((b) => this.baselineView(b));
  }

  async milestonesOf(baselineId: string): Promise<MilestoneRow[]> {
    return (await this.store.milestones.list({ baselineId })).filter((m) => !m.deletedAt);
  }

  async depsOf(baselineId: string): Promise<MilestoneDependencyRow[]> {
    const ids = new Set((await this.milestonesOf(baselineId)).map((m) => m.id));
    return (await this.store.milestoneDependencies.list()).filter((d) => ids.has(d.milestoneId));
  }

  async listMilestones(ctx: RequestContext, baselineId: string) {
    await read(this.p, ctx, 'm5.dashboard.read');
    await this.requireBaseline(baselineId);
    const ms = await this.milestonesOf(baselineId);
    const deps = await this.depsOf(baselineId);
    return sortByBase(ms).map((m) => this.milestoneView(m, deps));
  }

  /** Référence courante d'un scénario : gelée, sinon la dernière version. */
  async currentBaseline(scenario: M5Scenario): Promise<BaselineRow | undefined> {
    const rows = await this.store.baselines.list({ scenario });
    return (
      rows.find((b) => b.status === 'frozen') ??
      rows.filter((b) => b.status === 'draft').sort((a, b) => b.version - a.version)[0]
    );
  }

  // ───────────────────────────── Import du plan ─────────────────────────────

  /**
   * Importe un plan (P2-1) en référence `draft` : jalons, dates de référence, dépendances,
   * prévision initiale. Idempotent par (scénario, SHA-256 du plan canonique).
   */
  async importPlan(
    ctx: RequestContext,
    plan: PlanInput,
  ): Promise<{ baseline: BaselineRow; created: boolean }> {
    const sha = sha256Hex(canonicalJson(plan));
    const existing = (await this.store.baselines.list({ scenario: plan.scenario })).find(
      (b) => b.importedSha256 === sha,
    );
    if (existing) return { baseline: existing, created: false };
    return write(this.p, ctx, 'm5.milestone.write', undefined, async (tctx) => {
      const version =
        (await this.store.baselines.list({ scenario: plan.scenario })).reduce(
          (m, b) => Math.max(m, b.version),
          0,
        ) + 1;
      const baseline: BaselineRow = {
        id: newId(this.p.clock),
        scenario: plan.scenario,
        name: plan.name,
        version,
        status: 'draft',
        day0: dayToDate(plan.day0),
        importedFrom: plan.importedFrom ?? null,
        importedSha256: sha,
        frozenAt: null,
        signatureDocVersionId: null,
        supersededAt: null,
        changeReason: null,
        createdAt: this.p.clock.now(),
      };
      await this.store.baselines.save(tctx, baseline);
      const ids = new Map<string, string>();
      const now = this.p.clock.now();
      for (const m of plan.milestones) {
        const row: MilestoneRow = {
          id: newId(this.p.clock),
          baselineId: baseline.id,
          planCode: m.planCode,
          kind: m.kind ?? 'milestone',
          name: m.name,
          phase: m.phase ?? null,
          wave: m.wave ?? null,
          productIds: m.productIds ?? [],
          authorizationDetailId: null,
          critical: m.critical ?? false,
          baseStartMonth: m.startMonth ?? null,
          baseEndMonth: m.endMonth,
          baseEndOptMonth: m.endOptMonth ?? null,
          baseEndPessMonth: m.endPessMonth ?? null,
          baseStartDate:
            m.startMonth === undefined
              ? null
              : dayToDate(planMonthToDay(plan.day0, m.startMonth, 'start')),
          baseEndDate: dayToDate(planMonthToDay(plan.day0, m.endMonth, 'end')),
          forecastEndDate: null,
          forecastNote: m.forecastNote ?? null,
          forecastInputDate:
            m.forecastMonth === undefined
              ? null
              : dayToDate(planMonthToDay(plan.day0, m.forecastMonth, 'end')),
          actualStartDate: null,
          actualEndDate: null,
          status: 'not_started',
          officialDelayText: null,
          industryDelayText: null,
          ownerPersonId: null,
          sourceRef: m.sourceRef,
          deletedAt: null,
          deletedReason: null,
          createdAt: now,
          updatedAt: now,
        };
        ids.set(m.planCode, row.id);
        await this.store.milestones.save(tctx, row);
      }
      for (const m of plan.milestones) {
        for (const d of m.dependsOn ?? []) {
          const dep = ids.get(d.planCode);
          if (!dep)
            fail('VALIDATION', 'unknown_dependency', {
              planCode: m.planCode,
              dependsOn: d.planCode,
            });
          await this.store.milestoneDependencies.save(tctx, {
            milestoneId: ids.get(m.planCode) as string,
            dependsOnId: dep,
            lagDays: d.lagDays ?? 0,
            soft: d.soft ?? false,
          });
        }
      }
      await this.recomputeIn(tctx, baseline.id);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m5Ref('baseline', baseline.id),
        after: {
          scenario: plan.scenario,
          version,
          milestones: plan.milestones.length,
          sha256: sha,
        },
      });
      await publish(this.p, tctx, homologationBaselineCreated, {
        baselineId: baseline.id as UUID,
        scenario: baseline.scenario,
        version,
      });
      return { baseline, created: true };
    });
  }

  // ───────────────────────────── Prévision ─────────────────────────────

  /** Plancher de prévision issu de l'autorisation liée (`undefined` si aucun). */
  private async authorizationFloor(
    m: MilestoneRow,
  ): Promise<{ actual?: IsoDay; floor?: IsoDay; exceeded?: boolean }> {
    if (!m.authorizationDetailId) return {};
    const a = await this.store.authorizations.get(m.authorizationDetailId);
    if (!a) return {};
    if (a.issuedAt) return { actual: torontoDay(a.issuedAt) };
    if (!a.submittedAt) return {};
    const due = await this.authorizations.standardDueAt(a);
    const exceeded = Boolean(due && due < this.p.clock.now());
    if (await this.flags.get('M5_FORECAST_USE_BENCHMARK')) {
      const bench = (await this.store.benchmarks.list({ subtype: a.subtype }))
        .map((x) => x.daysToDecision ?? 0)
        .reduce((x, y) => Math.max(x, y), 0);
      if (bench > 0) {
        return { floor: addDays(torontoDay(a.acknowledgedAt ?? a.submittedAt), bench), exceeded };
      }
    }
    return { ...(due ? { floor: torontoDay(due) } : {}), exceeded };
  }

  /** Recalcule prévisions, écarts et états (passe avant). Renvoie les jalons modifiés. */
  async recomputeIn(
    tctx: TxRequestContext,
    baselineId: string,
  ): Promise<{ changed: { before: MilestoneRow; after: MilestoneRow }[] }> {
    const ms = await this.milestonesOf(baselineId);
    const deps = await this.depsOf(baselineId);
    const byId = new Map(ms.map((m) => [m.id, m]));
    const order = topoOrder(ms, deps);
    const today = torontoDay(this.p.clock.now());
    const result = new Map<string, MilestoneRow>();
    const changed: { before: MilestoneRow; after: MilestoneRow }[] = [];
    for (const id of order) {
      const m = byId.get(id) as MilestoneRow;
      const link = await this.authorizationFloor(m);
      const next: MilestoneRow = { ...m };
      if (link.actual && !next.actualEndDate) next.actualEndDate = dayToDate(link.actual);
      const base = dateToDay(m.baseEndDate);
      let forecast: IsoDay = m.forecastInputDate ? dateToDay(m.forecastInputDate) : base;
      for (const d of deps.filter((x) => x.milestoneId === id)) {
        const pred = result.get(d.dependsOnId) ?? byId.get(d.dependsOnId);
        if (!pred) continue;
        const predEnd = dateToDay(pred.actualEndDate ?? pred.forecastEndDate ?? pred.baseEndDate);
        const gap = Math.max(0, diffDays(dateToDay(pred.baseEndDate), base));
        forecast = maxDay(forecast, addDays(predEnd, d.lagDays + gap));
      }
      if (link.floor) forecast = maxDay(forecast, link.floor);
      next.forecastEndDate = next.actualEndDate ? next.actualEndDate : dayToDate(forecast);
      next.status = nextStatus(next, today, Boolean(link.exceeded));
      result.set(id, next);
      if (
        next.forecastEndDate?.getTime() !== m.forecastEndDate?.getTime() ||
        next.status !== m.status ||
        next.actualEndDate?.getTime() !== m.actualEndDate?.getTime()
      ) {
        next.updatedAt = this.p.clock.now();
        await this.store.milestones.save(tctx, next);
        changed.push({ before: m, after: next });
      }
    }
    return { changed };
  }

  /** Glissements à publier (jalons critiques dont la prévision a changé). */
  private slipsOf(changed: { before: MilestoneRow; after: MilestoneRow }[]): MilestoneSlip[] {
    return changed
      .filter(
        (c) =>
          c.after.critical &&
          c.after.forecastEndDate &&
          c.before.forecastEndDate?.getTime() !== c.after.forecastEndDate.getTime(),
      )
      .map((c) => ({
        milestoneId: c.after.id,
        planCode: c.after.planCode,
        wave: c.after.wave,
        baselineDate: dateToDay(c.after.baseEndDate),
        oldForecast: day(c.before.forecastEndDate),
        newForecast: dateToDay(c.after.forecastEndDate as Date),
        varianceDays: MilestoneService.variance(c.after),
        critical: true,
      }));
  }

  private async publishSlips(tctx: TxRequestContext, slips: MilestoneSlip[]) {
    for (const s of slips) {
      await publish(this.p, tctx, homologationMilestoneSlipped, {
        milestoneId: s.milestoneId as UUID,
        planCode: s.planCode,
        baselineDate: s.baselineDate,
        ...(s.oldForecast ? { oldForecast: s.oldForecast } : {}),
        newForecast: s.newForecast,
        varianceDays: s.varianceDays,
        critical: s.critical,
        ...(s.wave ? { wave: s.wave } : {}),
      });
    }
  }

  /** Recalcul (chaque nuit, ou après une mise à jour d'autorisation). */
  async recompute(ctx: RequestContext, baselineId: string): Promise<MilestoneSlip[]> {
    const slips = await this.p.transactions.run(ctx, async (tctx) => {
      const { changed } = await this.recomputeIn(tctx, baselineId);
      const s = this.slipsOf(changed);
      await this.publishSlips(tctx, s);
      return s;
    });
    await this.notify(ctx, slips);
    return slips;
  }

  private async notify(ctx: RequestContext, slips: MilestoneSlip[]) {
    if (!slips.length) return;
    for (const o of this.slipObservers) await o(ctx, slips);
  }

  /** `PATCH /milestones/:id` : prévision, réel, état (motif) ; successeurs recalculés. */
  async patch(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5MilestonePatchBodySchema, body);
    const m = await this.requireMilestone(id);
    const out = await write(
      this.p,
      ctx,
      'm5.milestone.write',
      { entity: m5Ref('milestone', id) },
      async (tctx) => {
        const next: MilestoneRow = { ...m, updatedAt: this.p.clock.now() };
        if (b.forecastEndDate) next.forecastInputDate = dayToDate(b.forecastEndDate);
        if (b.forecastNote) next.forecastNote = b.forecastNote;
        if (b.actualStartDate) next.actualStartDate = dayToDate(b.actualStartDate);
        if (b.actualEndDate) {
          if (m.critical && !b.evidenceDocumentId && !m.authorizationDetailId) {
            fail('VALIDATION', 'evidence_required', { milestoneId: id });
          }
          next.actualEndDate = dayToDate(b.actualEndDate);
        }
        if (b.status) {
          if (
            b.status === 'cancelled' ||
            b.status === 'not_applicable' ||
            b.status === 'in_progress'
          ) {
            next.status = b.status;
          } else {
            fail('VALIDATION', 'status_computed', { status: b.status });
          }
        } else if (b.actualStartDate && next.status === 'not_started') {
          next.status = 'in_progress';
        }
        await this.store.milestones.save(tctx, next);
        await audit(this.p, tctx, {
          action: 'update',
          entity: m5Ref('milestone', id),
          before: toJson(m),
          after: toJson(next),
          reason: b.reason,
        });
        const { changed } = await this.recomputeIn(tctx, m.baselineId);
        // Le jalon modifié lui-même : comparer à son état avant la saisie.
        const self = changed.find((c) => c.after.id === id);
        if (self) self.before = m;
        const slips = this.slipsOf(changed);
        await this.publishSlips(tctx, slips);
        const after = (await this.store.milestones.get(id)) as MilestoneRow;
        if (after.actualEndDate && !m.actualEndDate) {
          await publish(this.p, tctx, homologationMilestoneCompleted, {
            milestoneId: id as UUID,
            actualEndDate: dateToDay(after.actualEndDate),
          });
        }
        const deps = await this.depsOf(m.baselineId);
        return {
          slips,
          result: {
            milestone: this.milestoneView(after, deps),
            successors: changed
              .filter((c) => c.after.id !== id)
              .map((c) => this.milestoneView(c.after, deps)),
          },
        };
      },
    );
    await this.notify(ctx, out.slips);
    return out.result;
  }

  /** Chemin critique (§7) : chaîne qui détermine la fin du dernier jalon de la vague. */
  async criticalPath(ctx: RequestContext, scenario: M5Scenario, wave?: string) {
    await read(this.p, ctx, 'm5.dashboard.read');
    const b = await this.currentBaseline(scenario);
    if (!b) fail('NOT_FOUND', 'baseline_not_found', { scenario });
    const ms = await this.milestonesOf(b.id);
    const deps = await this.depsOf(b.id);
    const pool = ms.filter((m) => !wave || m.wave === wave);
    if (!pool.length) fail('NOT_FOUND', 'wave_not_found', { wave: wave ?? '' });
    const end = (m: MilestoneRow) =>
      dateToDay(m.actualEndDate ?? m.forecastEndDate ?? m.baseEndDate);
    const last = [...pool].sort((x, y) => end(y).localeCompare(end(x)))[0] as MilestoneRow;
    const byId = new Map(ms.map((m) => [m.id, m]));
    const chain = [last.id];
    let cur = last;
    for (;;) {
      const preds = deps
        .filter((d) => d.milestoneId === cur.id)
        .map((d) => byId.get(d.dependsOnId))
        .filter((x): x is MilestoneRow => Boolean(x));
      if (!preds.length) break;
      cur = preds.sort((x, y) => end(y).localeCompare(end(x)))[0] as MilestoneRow;
      chain.unshift(cur.id);
    }
    return {
      scenario,
      milestoneIds: chain,
      endDate: end(last),
      slackDays: diffDays(end(last), dateToDay(last.baseEndDate)),
    };
  }

  // ───────────────────────────── Gel et versions ─────────────────────────────

  private freezeSnapshot(b: BaselineRow, ms: MilestoneRow[]) {
    return toJson({
      baselineId: b.id,
      scenario: b.scenario,
      version: b.version,
      milestones: sortByBase(ms).map((m) => ({
        planCode: m.planCode,
        baseEndDate: dateToDay(m.baseEndDate),
        baseStartDate: day(m.baseStartDate),
      })),
    });
  }

  /** Défi de signature `approved` du gel (instantané calculé côté serveur). */
  async freezeChallenge(ctx: RequestContext, id: string): Promise<SignatureChallenge> {
    const b = await this.requireBaseline(id);
    if (b.status !== 'draft') fail('INVALID_STATE', 'baseline_not_draft', { id });
    await this.p.authz.assert(ctx, 'm5.baseline.freeze', { entity: m5Ref('baseline', id) });
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m5Ref('baseline', id),
        snapshot: this.freezeSnapshot(b, await this.milestonesOf(id)),
      },
      meaning: 'approved',
    });
  }

  /** Gel signé (`approved`) ; l'ancienne référence gelée du scénario passe à `superseded`. */
  async freeze(ctx: RequestContext, id: string, body: unknown) {
    const { esign } = parseInput(m5BaselineFreezeBodySchema, body);
    return write(
      this.p,
      ctx,
      'm5.baseline.freeze',
      { entity: m5Ref('baseline', id) },
      async (tctx) => {
        const b = await this.requireBaseline(id);
        if (b.status !== 'draft') fail('INVALID_STATE', 'baseline_not_draft', { id });
        const sig = await this.p.esign.sign(tctx, esign);
        if (sig.meaning !== 'approved') fail('VALIDATION', 'approved_signature_required');
        const now = this.p.clock.now();
        for (const other of await this.store.baselines.list({ scenario: b.scenario })) {
          if (other.status === 'frozen') {
            await this.store.baselines.save(tctx, {
              ...other,
              status: 'superseded',
              supersededAt: now,
            });
          }
        }
        const next: BaselineRow = { ...b, status: 'frozen', frozenAt: now };
        await this.store.baselines.save(tctx, next);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: m5Ref('baseline', id),
          before: { status: b.status },
          after: { status: 'frozen', signatureId: sig.id },
        });
        await publish(this.p, tctx, homologationBaselineFrozen, {
          baselineId: id as UUID,
          scenario: b.scenario,
          version: b.version,
        });
        return this.baselineView(next);
      },
    );
  }

  /** Nouvelle version `draft` copiée de la référence (motif obligatoire). */
  async rebaseline(ctx: RequestContext, id: string, body: unknown) {
    const { reason } = parseInput(m5RebaselineBodySchema, body);
    return write(
      this.p,
      ctx,
      'm5.baseline.freeze',
      { entity: m5Ref('baseline', id) },
      async (tctx) => {
        const b = await this.requireBaseline(id);
        const version =
          (await this.store.baselines.list({ scenario: b.scenario })).reduce(
            (m, x) => Math.max(m, x.version),
            0,
          ) + 1;
        const nb: BaselineRow = {
          ...b,
          id: newId(this.p.clock),
          version,
          status: 'draft',
          frozenAt: null,
          signatureDocVersionId: null,
          supersededAt: null,
          changeReason: reason,
          importedSha256: null,
          createdAt: this.p.clock.now(),
        };
        await this.store.baselines.save(tctx, nb);
        const ms = await this.milestonesOf(id);
        const map = new Map<string, string>();
        for (const m of ms) {
          const nm: MilestoneRow = { ...m, id: newId(this.p.clock), baselineId: nb.id };
          map.set(m.id, nm.id);
          await this.store.milestones.save(tctx, nm);
        }
        for (const d of await this.depsOf(id)) {
          await this.store.milestoneDependencies.save(tctx, {
            ...d,
            milestoneId: map.get(d.milestoneId) as string,
            dependsOnId: map.get(d.dependsOnId) as string,
          });
        }
        await audit(this.p, tctx, {
          action: 'create',
          entity: m5Ref('baseline', nb.id),
          after: { scenario: nb.scenario, version, copiedFrom: id },
          reason,
        });
        await publish(this.p, tctx, homologationBaselineCreated, {
          baselineId: nb.id as UUID,
          scenario: nb.scenario,
          version,
        });
        return this.baselineView(nb);
      },
    );
  }

  /** Lie un jalon à une autorisation (P2-6). */
  async linkAuthorization(
    ctx: RequestContext,
    milestoneId: string,
    authorizationDetailId: string,
    reason: string,
  ) {
    const m = await this.requireMilestone(milestoneId);
    await this.authorizations.require(authorizationDetailId);
    await write(this.p, ctx, 'm5.milestone.write', undefined, async (tctx) => {
      await this.store.milestones.save(tctx, {
        ...m,
        authorizationDetailId,
        updatedAt: this.p.clock.now(),
      });
      await audit(this.p, tctx, {
        action: 'link',
        entity: m5Ref('milestone', milestoneId),
        after: { authorizationDetailId },
        reason,
      });
    });
    return this.recompute(ctx, m.baselineId);
  }

  /** Instantané mensuel des jalons (P8-1). */
  async snapshot(
    tctx: TxRequestContext,
    baselineId: string,
    takenAt: Date,
  ): Promise<MilestoneSnapshotRow[]> {
    const out: MilestoneSnapshotRow[] = [];
    for (const m of await this.milestonesOf(baselineId)) {
      const s: MilestoneSnapshotRow = {
        id: newId(this.p.clock),
        milestoneId: m.id,
        takenAt,
        forecastEndDate: m.forecastEndDate,
        actualEndDate: m.actualEndDate,
        varianceDays: MilestoneService.variance(m),
        status: m.status,
      };
      await this.store.milestoneSnapshots.save(tctx, s);
      out.push(s);
    }
    return out;
  }
}

function sortByBase(ms: MilestoneRow[]): MilestoneRow[] {
  return [...ms].sort(
    (a, b) =>
      a.baseEndDate.getTime() - b.baseEndDate.getTime() || a.planCode.localeCompare(b.planCode),
  );
}

/** Ordre topologique (Kahn) ; cycle → erreur de validation. */
export function topoOrder(ms: MilestoneRow[], deps: MilestoneDependencyRow[]): string[] {
  const indeg = new Map(ms.map((m) => [m.id, 0]));
  for (const d of deps) indeg.set(d.milestoneId, (indeg.get(d.milestoneId) ?? 0) + 1);
  const queue = sortByBase(ms)
    .filter((m) => (indeg.get(m.id) ?? 0) === 0)
    .map((m) => m.id);
  const out: string[] = [];
  while (queue.length) {
    const id = queue.shift() as string;
    out.push(id);
    for (const d of deps.filter((x) => x.dependsOnId === id)) {
      const n = (indeg.get(d.milestoneId) ?? 0) - 1;
      indeg.set(d.milestoneId, n);
      if (n === 0) queue.push(d.milestoneId);
    }
  }
  if (out.length !== ms.length) fail('VALIDATION', 'dependency_cycle');
  return out;
}

function nextStatus(m: MilestoneRow, today: IsoDay, standardExceeded: boolean): M5MilestoneStatus {
  if (m.status === 'cancelled' || m.status === 'not_applicable') return m.status;
  if (m.actualEndDate) return 'done';
  const variance = MilestoneService.variance(m);
  if (variance > 0 && dateToDay(m.baseEndDate) < today) return 'late';
  if (variance > 0 || standardExceeded) return 'at_risk';
  if (m.actualStartDate || m.status === 'in_progress') return 'in_progress';
  return 'not_started';
}
