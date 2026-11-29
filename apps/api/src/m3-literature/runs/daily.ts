/**
 * Passe quotidienne de M3 (processeur du planificateur du travailleur, 02 h HE) : activation des
 * stratégies, relance automatique des exécutions en échec (au plus 3 tentatives au total, puis
 * l'échéance et l'alerte restent ouvertes pour le `pv_specialist`), planification et exécution
 * des fenêtres dues, puis tâches de début de mois (échantillon du contrôle qualité, lot M3-13).
 *
 * @packageDocumentation
 */
import type { IsoDate, RequestContext } from '@biovigil/contracts';
import type { StrategyService } from '../strategies/strategy.service.js';
import type { M3Store } from '../store/store.js';
import type { RunService } from './run.service.js';

/** Tentatives automatiques au plus (spec §3.1 étape 3). */
export const M3_MAX_AUTO_ATTEMPTS = 3;

/** Bilan d'une passe (même forme que `M3DailyOutcome` du travailleur). */
export interface M3DailyOutcome {
  runDate: string;
  activated: number;
  runs: number;
  retried: number;
  qcSampled: boolean;
}

/** Passe quotidienne. */
export class M3DailyProcessorService {
  /** Crochet de début de mois (contrôle qualité). */
  monthStart?: (ctx: RequestContext, runDate: IsoDate) => Promise<boolean>;
  /** Traitements quotidiens des autres lots (file de réessai vers M1…). */
  readonly dailyHooks: ((ctx: RequestContext, runDate: IsoDate) => Promise<void>)[] = [];

  constructor(
    private readonly strategies: StrategyService,
    private readonly runs: RunService,
    private readonly store: M3Store,
    private readonly systemContext: () => RequestContext,
  ) {}

  async daily(runDate: IsoDate): Promise<M3DailyOutcome> {
    const ctx = this.systemContext();
    const activated = (await this.strategies.activateDue(ctx, runDate)).length;
    let retried = 0;
    for (const f of await this.store.list('runs', { status: 'failed' })) {
      if (f.splitParentRunId !== null || f.attempts >= M3_MAX_AUTO_ATTEMPTS) continue;
      await this.runs.retry(ctx, f.id);
      retried += 1;
    }
    const runs = (await this.runs.planDue(ctx, runDate)).length;
    for (const hook of this.dailyHooks) await hook(ctx, runDate);
    const qcSampled =
      runDate.endsWith('-01') && this.monthStart ? await this.monthStart(ctx, runDate) : false;
    return { runDate, activated, runs, retried, qcSampled };
  }
}
