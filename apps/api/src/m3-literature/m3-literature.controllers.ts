/**
 * Contrôleurs et jetons de services de M3 (une ligne par lot).
 *
 * @packageDocumentation
 */
import type { Type } from '@nestjs/common';
import { M3_TOKENS } from './common/tokens.js';
import type { M3Services } from './services.js';
import { StrategiesController } from './strategies/strategies.controller.js';
import { RunsController } from './runs/runs.controller.js';
import { ArticlesController } from './articles/articles.controller.js';
import { CopiesController } from './copies/copies.controller.js';
import { OutcomesController } from './outcomes/outcomes.controller.js';
import { PeriodSummaryController } from './period-summary/period-summary.controller.js';
import { ImportsController } from './imports/imports.controller.js';
import { LocalSourcesController } from './local-sources/local-sources.controller.js';
import { QcController } from './qc/qc.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';

/** Contrôleurs de M3. */
export const M3_CONTROLLERS: readonly Type[] = [
  StrategiesController,
  RunsController,
  ArticlesController,
  CopiesController,
  OutcomesController,
  PeriodSummaryController,
  ImportsController,
  LocalSourcesController,
  QcController,
  DashboardController,
  // lots suivants
];

/** Services exposés sous leur jeton. */
export const M3_SERVICE_TOKENS: readonly (readonly [string, keyof M3Services])[] = [
  [M3_TOKENS.strategies, 'strategies'],
  [M3_TOKENS.runs, 'runs'],
  [M3_TOKENS.coverage, 'coverage'],
  [M3_TOKENS.articles, 'articles'],
  [M3_TOKENS.screening, 'screening'],
  [M3_TOKENS.copies, 'copies'],
  [M3_TOKENS.outcomes, 'outcomes'],
  [M3_TOKENS.handoff, 'handoff'],
  [M3_TOKENS.periodSummary, 'periodSummary'],
  [M3_TOKENS.imports, 'imports'],
  [M3_TOKENS.localSources, 'localSources'],
  [M3_TOKENS.qc, 'qc'],
  [M3_TOKENS.dashboard, 'dashboard'],
  [M3_TOKENS.evidence, 'evidence'],
  // lots suivants
];
