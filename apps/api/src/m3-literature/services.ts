/**
 * Assemblage des services de M3 sur une plateforme ({@link M3Platform}) et un dépôt
 * ({@link M3Store}). Chaque lot ajoute son service ici.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import type { M3Platform } from './common/platform.js';
import type { M3Store } from './store/store.js';
import { StrategyService } from './strategies/strategy.service.js';
import { RunService } from './runs/run.service.js';
import { CoverageService } from './coverage/coverage.service.js';
import { M3DailyProcessorService } from './runs/daily.js';
import { DedupeService } from './dedupe/dedupe.service.js';
import { ArticleService } from './articles/article.service.js';
import { ScreeningService } from './screening/l1/screening.service.js';
import { CopyService } from './copies/copy.service.js';
import { RefusingWatermarker } from './copies/watermark.js';
import { OutcomeService } from './outcomes/outcome.service.js';
import { HandoffService } from './handoff/handoff.service.js';
import { PeriodSummaryService } from './period-summary/period-summary.service.js';
import { ImportService } from './imports/import.service.js';
import { LocalSourceService } from './local-sources/local-source.service.js';
import { QcService } from './qc/qc.service.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { EvidenceService } from './evidence/evidence.service.js';

/** Dépendances de l'assemblage. */
export interface M3ServicesDeps {
  platform: M3Platform;
  store: M3Store;
  /** Contexte du système (travailleur, abonnements). */
  systemContext: () => RequestContext;
}

/** Services de M3. */
export interface M3Services {
  strategies: StrategyService;
  runs: RunService;
  coverage: CoverageService;
  daily: M3DailyProcessorService;
  dedupe: DedupeService;
  articles: ArticleService;
  screening: ScreeningService;
  copies: CopyService;
  outcomes: OutcomeService;
  handoff: HandoffService;
  periodSummary: PeriodSummaryService;
  imports: ImportService;
  localSources: LocalSourceService;
  qc: QcService;
  dashboard: DashboardService;
  evidence: EvidenceService;
}

/** Construit les services de M3. */
export function createM3Services(deps: M3ServicesDeps): M3Services {
  const { platform, store } = deps;
  const strategies = new StrategyService(platform, store);
  const runs = new RunService(platform, store);
  const coverage = new CoverageService(platform, store);
  const daily = new M3DailyProcessorService(strategies, runs, store, deps.systemContext);
  const dedupe = new DedupeService(platform, store);
  runs.ingestor = dedupe;
  const articles = new ArticleService(platform, store, dedupe);
  const screening = new ScreeningService(platform, store, articles);
  const copies = new CopyService(
    platform,
    store,
    platform.watermarker ?? new RefusingWatermarker(),
  );
  const outcomes = new OutcomeService(platform, store, articles, dedupe);
  const handoff = new HandoffService(platform, store);
  outcomes.onCaseConfirmed = (ctx, o) => handoff.afterConfirm(ctx, o);
  daily.dailyHooks.push((ctx) => handoff.retryFailed(ctx).then(() => undefined));
  const periodSummary = new PeriodSummaryService(platform, store, coverage);
  const localSources = new LocalSourceService(platform, store, articles);
  daily.dailyHooks.push((ctx) => localSources.planReviews(ctx).then(() => undefined));
  const qc = new QcService(platform, store);
  daily.monthStart = (ctx, runDate) => qc.monthly(ctx, runDate);
  return {
    strategies,
    runs,
    coverage,
    daily,
    dedupe,
    articles,
    screening,
    copies,
    outcomes,
    handoff,
    periodSummary,
    imports: new ImportService(platform, store, runs),
    localSources,
    qc,
    dashboard: new DashboardService(platform, store, {
      runs,
      coverage,
      screening,
      localSources,
      qc,
    }),
    evidence: new EvidenceService(platform, store),
  };
}
