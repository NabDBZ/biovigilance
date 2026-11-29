/**
 * Service de VAN (lot M5-30 ; P6) : glissement du jalon « 1re expédition » → mois de lancement →
 * recalcul des quatre scénarios, des options et des produits à part ; exécution `M5NpvRun`
 * (entrées, sorties, version du moteur et de la configuration, écart à la référence) ; alerte
 * `npv_delta` si la VAN de base varie de plus du seuil ou si une 1re expédition glisse d'au moins
 * un mois.
 *
 * `glissement = max(0, indiceMois(prévision) − indiceMois(référence))`, avec
 * `indiceMois(date) = (année − 2027) × 12 + mois` (janvier 2027 = 1).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { homologationNpvRecalculated, m5NpvRecalculateBodySchema } from '@biovigil/contracts/m5';
import { dateToDay, modelMonthIndex } from '../common/dates.js';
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
  write,
  type M5Platform,
} from '../common/platform.js';
import type { MilestoneService, MilestoneSlip } from '../milestones/milestone.service.js';
import type { M5Store, NpvRunRow } from '../store/store.js';
import { raiseAlert } from '../watch/alerts.js';
import type { NpvConfigProvider, NpvModelConfig, NpvScenarioName } from './config.js';
import {
  ModelDEngine,
  R2VariantEngine,
  roundHalfEven,
  type NpvEngine,
  type NpvResult,
} from './engine.js';

const SCENARIOS: NpvScenarioName[] = ['prudent', 'base', 'kit', 'favorable'];

/** Sortie résumée d'un scénario. */
export interface NpvScenarioSummary {
  name: string;
  npv: number;
  trough: number;
  paybackYear: number | null;
  ebitda2033: number;
}

/** Sorties stockées d'une exécution. */
export interface NpvOutputs {
  configId: string;
  synthetic: boolean;
  engineValidated: boolean;
  scenarios: NpvScenarioSummary[];
  options: NpvScenarioSummary[];
  standalone: NpvScenarioSummary[];
  r2?: NpvScenarioSummary[];
  /** Coût approximatif d'un mois de retard sur la vague la plus valorisée (M$). */
  npvPerMonthDelay: number;
}

/** Déclencheur d'un recalcul. */
export type NpvTrigger = 'manual' | 'milestone_slip' | 'reference_change' | 'system';

function summary(name: string, r: NpvResult): NpvScenarioSummary {
  return {
    name,
    npv: roundHalfEven(r.npv, 2),
    trough: roundHalfEven(r.trough, 2),
    paybackYear: r.paybackYear,
    ebitda2033: roundHalfEven(r.ebitdaByYear[2033] ?? 0, 2),
  };
}

/** Service de VAN. */
export class NpvService {
  private readonly engine: NpvEngine = new ModelDEngine();

  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly flags: M5Flags,
    private readonly milestones: MilestoneService,
    private readonly config: NpvConfigProvider,
  ) {}

  /** Version consignée : moteur + empreinte de la configuration. */
  modelVersion(cfg: NpvModelConfig, engine: NpvEngine = this.engine): string {
    return `${engine.version}+${cfg.id}@sha256:${sha256Hex(canonicalJson(cfg)).slice(0, 16)}`;
  }

  /** Glissement (mois) du jalon de 1re expédition de chaque vague, d'après le plan courant. */
  async waveSlips(
    cfg: NpvModelConfig,
  ): Promise<Record<string, { planCode: string; slip: number; milestoneId?: string }>> {
    const out: Record<string, { planCode: string; slip: number; milestoneId?: string }> = {};
    const b = await this.milestones.currentBaseline(cfg.baselineScenario);
    const ms = b ? await this.milestones.milestonesOf(b.id) : [];
    for (const [wave, planCode] of Object.entries(cfg.waveMilestones)) {
      const m = ms.find((x) => x.planCode === planCode);
      if (!m) {
        out[wave] = { planCode, slip: 0 };
        continue;
      }
      const cur = m.actualEndDate ?? m.forecastEndDate ?? m.baseEndDate;
      const slip = Math.max(
        0,
        modelMonthIndex(dateToDay(cur)) - modelMonthIndex(dateToDay(m.baseEndDate)),
      );
      out[wave] = { planCode, slip, milestoneId: m.id };
    }
    return out;
  }

  /** Calcul pur (sans écriture). */
  compute(
    cfg: NpvModelConfig,
    launchShift: (prod: NpvModelConfig['products'][number]) => number,
    r2: boolean,
  ): NpvOutputs {
    const prods = (group: string) =>
      cfg.products
        .filter((x) => x.group === group)
        .map((x) => ({
          ...x,
          referenceLaunchMonth: x.launchMonth,
          launchMonth: x.launchMonth + launchShift(x),
        }));
    const core = prods('core');
    const scenarios = SCENARIOS.map((n) => summary(n, this.engine.run(core, cfg.scenarios[n])));
    const options = prods('option').map((o) =>
      summary(o.key, this.engine.run([...core, o], cfg.scenarios.base)),
    );
    const standalone = prods('standalone').flatMap((s) => [
      summary(s.key, this.engine.run([s], cfg.scenarios.base)),
      summary(`${s.key}:prudent`, this.engine.run([s], cfg.scenarios.prudent)),
    ]);
    // Coût d'un mois de retard : écart de VAN de base pour un mois de retard de tous les lancements.
    const shifted = core.map((x) => ({ ...x, launchMonth: x.launchMonth + 1 }));
    const npvPerMonthDelay = roundHalfEven(
      this.engine.run(core, cfg.scenarios.base).npv -
        this.engine.run(shifted, cfg.scenarios.base).npv,
      2,
    );
    const out: NpvOutputs = {
      configId: cfg.id,
      synthetic: cfg.synthetic,
      engineValidated: this.engine.validated,
      scenarios,
      options,
      standalone,
      npvPerMonthDelay,
    };
    if (r2 && cfg.r2) {
      const e = new R2VariantEngine(cfg.r2);
      out.r2 = SCENARIOS.map((n) => summary(n, e.run(core, cfg.scenarios[n])));
    }
    return out;
  }

  private baseNpvOf(o: NpvOutputs): number {
    return o.scenarios.find((s) => s.name === 'base')?.npv ?? 0;
  }

  /** Référence (aucun glissement), créée une fois par configuration. */
  async ensureReference(tctx: TxRequestContext): Promise<NpvRunRow> {
    const cfg = await this.config.current();
    const version = this.modelVersion(cfg);
    const existing = (
      await this.store.npvRuns.list({ isReference: true, modelVersion: version })
    )[0];
    if (existing) return existing;
    const outputs = this.compute(cfg, () => 0, false);
    const row: NpvRunRow = {
      id: newId(this.p.clock),
      modelVersion: version,
      isReference: true,
      triggerMilestoneId: null,
      inputs: JSON.parse(canonicalJson({ products: cfg.products, slips: {} })),
      outputs: JSON.parse(canonicalJson(outputs)),
      baseNpv: this.baseNpvOf(outputs),
      deltaVsReference: 0,
      createdAt: this.p.clock.now(),
      createdBy: 'system',
    };
    await this.store.npvRuns.save(tctx, row);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m5Ref('npv_run', row.id),
      after: { reference: true, version },
    });
    return row;
  }

  /** Recalcul : lancements = référence + glissement de la vague (+ dérogations). */
  async recalculate(
    ctx: RequestContext,
    body: unknown,
    trigger: NpvTrigger = 'manual',
    triggerMilestoneId?: string,
  ): Promise<ReturnType<NpvService['view']>> {
    const b = parseInput(m5NpvRecalculateBodySchema, body);
    const permission = trigger === 'manual' ? 'm5.npv.recalculate' : null;
    return write(this.p, ctx, permission, undefined, async (tctx) => {
      const cfg = await this.config.current();
      const ref = await this.ensureReference(tctx);
      const slips = await this.waveSlips(cfg);
      const overrides = new Map((b.overrides ?? []).map((o) => [o.productId as string, o]));
      const shift = (prod: NpvModelConfig['products'][number]) => {
        const o = prod.productId ? overrides.get(prod.productId) : undefined;
        if (o?.launchMonth) return o.launchMonth - prod.launchMonth;
        return slips[prod.wave]?.slip ?? 0;
      };
      const outputs = this.compute(cfg, shift, await this.flags.get('M5_NPV_R2_VARIANT'));
      const baseNpv = this.baseNpvOf(outputs);
      const delta = roundHalfEven(baseNpv - ref.baseNpv, 2);
      const row: NpvRunRow = {
        id: newId(this.p.clock),
        modelVersion: this.modelVersion(cfg),
        isReference: false,
        triggerMilestoneId: triggerMilestoneId ?? null,
        inputs: JSON.parse(
          canonicalJson({
            products: cfg.products.map((x) => ({
              key: x.key,
              wave: x.wave,
              launchMonth: x.launchMonth + shift(x),
            })),
            slips,
            reason: b.reason,
          }),
        ),
        outputs: JSON.parse(canonicalJson(outputs)),
        baseNpv,
        deltaVsReference: delta,
        createdAt: this.p.clock.now(),
        createdBy: trigger === 'manual' ? 'user' : 'system',
      };
      await this.store.npvRuns.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m5Ref('npv_run', row.id),
        after: { baseNpv, delta, trigger, synthetic: cfg.synthetic },
        metadata: { reason: b.reason },
      });
      await publish(this.p, tctx, homologationNpvRecalculated, {
        runId: row.id as UUID,
        baseNpv,
        deltaVsReference: delta,
        trigger,
      });
      const maxSlip = Math.max(0, ...Object.values(slips).map((s) => s.slip));
      if (Math.abs(delta) > cfg.deltaAlertThreshold || maxSlip >= 1) {
        await raiseAlert(this.p, this.store, tctx, {
          type: 'npv_delta',
          severity: Math.abs(delta) > cfg.deltaAlertThreshold ? 'high' : 'medium',
          dedupKey: `npv_delta:${row.id}`,
          title: 'VAN recalculée : écart à la référence',
          summary: `Écart de VAN de base ${delta.toFixed(2)} M$ (estimation${cfg.synthetic ? ', données synthétiques' : ''}) ; glissement maximal ${maxSlip} mois.`,
          entityType: 'M5NpvRun',
          entityId: row.id,
        });
      }
      return this.view(row);
    });
  }

  /** Observateur des glissements de jalons (P6-1). */
  async onSlips(ctx: RequestContext, slips: MilestoneSlip[]): Promise<void> {
    const cfg = await this.config.current();
    const firstShip = new Set(Object.values(cfg.waveMilestones));
    const hit = slips.find((s) => firstShip.has(s.planCode));
    if (!hit) return;
    await this.recalculate(
      ctx,
      { reason: `Glissement du jalon ${hit.planCode}` },
      'milestone_slip',
      hit.milestoneId,
    );
  }

  view(r: NpvRunRow) {
    const o = r.outputs as unknown as NpvOutputs;
    return {
      id: r.id,
      modelVersion: r.modelVersion,
      isReference: r.isReference,
      triggerMilestoneId: r.triggerMilestoneId,
      baseNpv: r.baseNpv,
      deltaVsReference: r.deltaVsReference,
      scenarios: o.scenarios.map((s) => ({ ...s, name: s.name as NpvScenarioName })),
      createdBy: r.createdBy as 'user' | 'system',
      createdAt: r.createdAt.toISOString(),
    };
  }

  async listRuns(ctx: RequestContext) {
    await read(this.p, ctx, 'm5.npv.read');
    return (await this.store.npvRuns.list())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => this.view(r));
  }

  async getRun(ctx: RequestContext, id: string) {
    await read(this.p, ctx, 'm5.npv.read');
    const r = await this.store.npvRuns.get(id);
    if (!r) fail('NOT_FOUND', 'npv_run_not_found', { id });
    return { ...this.view(r), outputs: r.outputs as unknown as NpvOutputs };
  }

  /** Dernière exécution non de référence (ou la référence). */
  async latest(): Promise<NpvRunRow | undefined> {
    const runs = await this.store.npvRuns.list();
    const byDate = (a: NpvRunRow, b: NpvRunRow) => b.createdAt.getTime() - a.createdAt.getTime();
    return runs.filter((r) => !r.isReference).sort(byDate)[0] ?? runs.sort(byDate)[0];
  }
}
