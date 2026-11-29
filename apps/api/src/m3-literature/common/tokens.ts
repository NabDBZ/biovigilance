/**
 * Jetons d'injection Nest de M3.
 *
 * @packageDocumentation
 */

/** Jetons d'injection de M3. */
export const M3_TOKENS = {
  platform: 'biovigil:m3:Platform',
  store: 'biovigil:m3:Store',
  services: 'biovigil:m3:Services',
  strategies: 'biovigil:m3:StrategyService',
  runs: 'biovigil:m3:RunService',
  coverage: 'biovigil:m3:CoverageService',
  imports: 'biovigil:m3:ImportService',
  articles: 'biovigil:m3:ArticleService',
  screening: 'biovigil:m3:ScreeningService',
  outcomes: 'biovigil:m3:OutcomeService',
  handoff: 'biovigil:m3:HandoffService',
  copies: 'biovigil:m3:CopyService',
  localSources: 'biovigil:m3:LocalSourceService',
  qc: 'biovigil:m3:QcService',
  periodSummary: 'biovigil:m3:PeriodSummaryService',
  dashboard: 'biovigil:m3:DashboardService',
  evidence: 'biovigil:m3:EvidenceService',
} as const;
