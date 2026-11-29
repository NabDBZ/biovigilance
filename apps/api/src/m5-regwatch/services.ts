/**
 * Assemblage des services de domaine de M5 à partir de la plateforme et du dépôt.
 *
 * @packageDocumentation
 */
import {
  AuthorizationService,
  type AuthorizationOptions,
} from './authorizations/authorization.service.js';
import { BaselineImportService } from './import/baselines/baseline-import.service.js';
import { KpiService } from './kpi/kpi.service.js';
import { M5Flags } from './common/flags.js';
import type { M5Platform } from './common/platform.js';
import { MilestoneService } from './milestones/milestone.service.js';
import { StaticNpvConfigProvider, type NpvConfigProvider } from './npv/config.js';
import { NpvService } from './npv/npv.service.js';
import { TextPdfRenderer, type ReportRenderer } from './report/renderer.js';
import { MonthlyReportService } from './report/report.service.js';
import { IngestionService } from './sources/ingestion.service.js';
import {
  SourceService,
  UnavailableIngestionDispatcher,
  type M5IngestionDispatcher,
} from './sources/source.service.js';
import { WatchService } from './watch/watch.service.js';
import { LicensorService } from './licensors/licensor.service.js';
import { SearchService } from './searches/search.service.js';
import { RegchangeService } from './regchange/regchange.service.js';
import { QuestionService } from './regchange/question.service.js';
import { LegacyImportService } from './import/legacy-import.service.js';
import { MemoryLegacyFileSource, type LegacyFileSource } from './import/legacy-files.js';
import { ReferenceService } from './reference/reference.service.js';
import type { M5Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M5ServicesDeps {
  platform: M5Platform;
  store: M5Store;
  options: M5Options;
  /** Configuration de la VAN (défaut : démonstration synthétique). */
  npvConfig?: NpvConfigProvider;
  /** Rendu PDF du rapport (défaut : doublure texte). */
  renderer?: ReportRenderer;
  /** File des exécutions du travailleur (défaut : indisponible, exécution refusée). */
  dispatcher?: M5IngestionDispatcher;
  /** Fichiers antérieurs (défaut : aucun fichier ; `file_missing` à l'import). */
  legacyFiles?: LegacyFileSource;
}

/** Options de M5. */
export type M5Options = AuthorizationOptions;

/** Services de M5. */
export interface M5Services {
  platform: M5Platform;
  store: M5Store;
  flags: M5Flags;
  reference: ReferenceService;
  authorizations: AuthorizationService;
  milestones: MilestoneService;
  npv: NpvService;
  baselineImport: BaselineImportService;
  kpis: KpiService;
  reports: MonthlyReportService;
  ingestion: IngestionService;
  sources: SourceService;
  watch: WatchService;
  licensors: LicensorService;
  searches: SearchService;
  regchanges: RegchangeService;
  questions: QuestionService;
  legacyImport: LegacyImportService;
}

/** Construit les services de M5. */
export function createM5Services(deps: M5ServicesDeps): M5Services {
  const { platform, store } = deps;
  const flags = new M5Flags(platform.settings);
  const reference = new ReferenceService(platform, store);
  const authorizations = new AuthorizationService(platform, store, reference, deps.options);
  const milestones = new MilestoneService(platform, store, flags, authorizations);
  const npv = new NpvService(
    platform,
    store,
    flags,
    milestones,
    deps.npvConfig ?? new StaticNpvConfigProvider(),
  );
  milestones.slipObservers.push((ctx, slips) => npv.onSlips(ctx, slips));
  const baselineImport = new BaselineImportService(platform, store, milestones);
  const kpis = new KpiService(platform, store, authorizations, milestones, npv);
  const reports = new MonthlyReportService(
    platform,
    store,
    flags,
    kpis,
    milestones,
    npv,
    deps.renderer ?? new TextPdfRenderer(),
  );
  const ingestion = new IngestionService(platform, store, reference);
  const sources = new SourceService(
    platform,
    store,
    deps.dispatcher ?? new UnavailableIngestionDispatcher(),
  );
  const watch = new WatchService(platform, store);
  const licensors = new LicensorService(platform, store);
  const searches = new SearchService(platform, store);
  const regchanges = new RegchangeService(platform, store);
  const questions = new QuestionService(platform, store);
  const legacyImport = new LegacyImportService(
    platform,
    store,
    baselineImport,
    deps.legacyFiles ?? new MemoryLegacyFileSource(),
  );
  return {
    platform,
    store,
    flags,
    reference,
    authorizations,
    milestones,
    npv,
    baselineImport,
    kpis,
    reports,
    ingestion,
    sources,
    watch,
    licensors,
    searches,
    regchanges,
    questions,
    legacyImport,
  };
}
