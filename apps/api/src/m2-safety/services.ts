/**
 * Assemblage des services de M2 sur une plateforme et un dépôt, et abonnements aux événements.
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import {
  coreDocumentVersionStatusChanged,
  corePresentationDinStatusChanged,
  icsrMeddraVersionActivated,
} from '@biovigil/contracts';
import { literaturePeriodSummaryReady } from '@biovigil/contracts/m3';
import type { M1CasePort } from './adapters/m1/m1-client.js';
import type { M3LiteraturePort } from './adapters/m3/m3-client.js';
import type { M6SubmissionPort } from './adapters/m6/m6-client.js';
import { registerM6Receipts } from './adapters/m6/receipts.js';
import { registerM2Consumers } from './consumers/consumers.js';
import { CompilationService } from './compilation/compilation.service.js';
import { fail, type M2Platform } from './common/platform.js';
import { ExposureService } from './exposure/exposure.service.js';
import { ForeignActionService } from './foreign-actions/foreign-action.service.js';
import { HcRequestService } from './hc-requests/hc-request.service.js';
import { ReferenceService } from './reference/reference.service.js';
import { ReportDocumentService } from './reports/document.service.js';
import { ReportWorkflowService } from './reports/workflow/report-workflow.service.js';
import type { AiReviewGatePort } from './reports/workflow/ai-review-gate.js';
import { SignificantChangeService } from './significant-change/notice.service.js';
import {
  SignalService,
  type DocumentVersionPort,
  type LicensingPort,
} from './signals/signal.service.js';
import { AsrScheduler } from './reports/scheduler/asr-scheduler.js';
import { M2JobsService } from './jobs/jobs.service.js';
import { DetectionService } from './detection/detection.service.js';
import { SafetyMeetingService } from './meetings/meeting.service.js';
import { RmpService } from './rmp/rmp.service.js';
import { CommitmentService } from './rmp/commitments/commitment.service.js';
import { RiskCommunicationService } from './risk-comms/risk-comm.service.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { InspectionPackageService } from './inspection/inspection.service.js';
import {
  ForeignWatchService,
  type ForeignWatchDeps,
  type IngredientPort,
} from './foreign-watch/foreign-watch.service.js';
import type { M2Store } from './store/store.js';

/** Dépendances de l'assemblage. */
export interface M2ServicesDeps {
  platform: M2Platform;
  store: M2Store;
  /** API agrégée de M1 (DC-M2-03) ; absente : la compilation est refusée. */
  m1?: M1CasePort;
  /** Synthèse de période de M3 ; absente : section « non disponible ». */
  m3?: M3LiteraturePort;
  /** Soumissions de M6 (`POST /api/v1/m6/submissions`, INT-02). */
  m6?: M6SubmissionPort;
  /** Licence croisée des produits (REQ-M2-019) ; absente : vrai (valeur prudente). */
  licensing?: LicensingPort;
  /** Noms des ingrédients actifs (filtre de la veille étrangère) ; absent : aucun. */
  ingredients?: IngredientPort;
  /** Options des connecteurs de veille (tests). */
  foreignWatch?: Omit<ForeignWatchDeps, 'ingredients'>;
  /** Relecture IA (IA-01 L7) : barrière avant la revue et mention au manifeste de signature. */
  aiReview?: AiReviewGatePort;
  /** Document M0 d'une version (évaluation d'un signal) ; absent : évaluation refusée. */
  documentVersions?: DocumentVersionPort;
  /**
   * Version MedDRA active de M1 (service public, en processus) ; absente ou sans version active :
   * la dernière version annoncée par l'événement d'activation (état tenu en mémoire).
   */
  activeMeddraVersion?: () => Promise<string | undefined>;
}

/** Services de M2. */
export interface M2Services {
  reference: ReferenceService;
  scheduler: AsrScheduler;
  exposure: ExposureService;
  compilation: CompilationService;
  documents: ReportDocumentService;
  notices: SignificantChangeService;
  reports: ReportWorkflowService;
  hcRequests: HcRequestService;
  signals: SignalService;
  foreignActions: ForeignActionService;
  /** Tâches de fond déclenchées par le travailleur. */
  jobs: M2JobsService;
  /** Moteur de détection (M2-12). */
  detection: DetectionService;
  /** Réunions d'innocuité (M2-14). */
  meetings: SafetyMeetingService;
  /** Veille des autorités étrangères (M2-15). */
  foreignWatch: ForeignWatchService;
  /** PGR (M2-18). */
  rmps: RmpService;
  /** Engagements de PGR et CSO-tRMP (M2-19). */
  commitments: CommitmentService;
  /** Communications sur les risques (M2-20). */
  riskComms: RiskCommunicationService;
  /** Tableau de bord et indicateurs (M2-21). */
  dashboard: DashboardService;
  /** Paquet d'inspection (M2-21). */
  inspection: InspectionPackageService;
  /** État tenu par les abonnements (version MedDRA active, synthèses M3 annoncées). */
  state: M2RuntimeState;
}

/** État tenu par les abonnements. */
export interface M2RuntimeState {
  meddraVersion?: string;
  literatureReady: { substanceId: string; from: string; to: string; documentVersionId: string }[];
}

/** Construit les services de M2. */
export function createM2Services(deps: M2ServicesDeps): M2Services {
  const { platform, store } = deps;
  const reference = new ReferenceService(platform, store);
  const scheduler = new AsrScheduler(platform, store);
  reference.onApproved(async (tctx, s) => {
    await scheduler.planReports(tctx, s);
  });
  const exposure = new ExposureService(platform, store);
  const state: M2RuntimeState = { literatureReady: [] };
  const m1: M1CasePort = deps.m1 ?? {
    fetchCases: async () => fail('INVALID_STATE', 'm1_not_connected'),
  };
  const compilation = new CompilationService(platform, store, exposure, {
    m1,
    ...(deps.m3 ? { m3: deps.m3 } : {}),
    meddraVersion: async () => (await deps.activeMeddraVersion?.()) ?? state.meddraVersion,
  });
  const documents = new ReportDocumentService(platform, store, compilation);
  const notices = new SignificantChangeService(platform, store, deps.m6 ? { m6: deps.m6 } : {});
  const reports = new ReportWorkflowService(platform, store, notices, {
    ...(deps.m6 ? { m6: deps.m6 } : {}),
    documents,
    ...(deps.aiReview ? { aiReview: deps.aiReview } : {}),
  });
  const hcRequests = new HcRequestService(platform, store);
  const signals = new SignalService(platform, store, deps.licensing, deps.documentVersions);
  const foreignActions = new ForeignActionService(
    platform,
    store,
    notices,
    deps.m6 ? { m6: deps.m6 } : {},
  );
  const jobs = new M2JobsService(platform);
  jobs.register('asr_tick', async (ctx) => ({ ...(await scheduler.tick(ctx)) }));
  const detection = new DetectionService(platform, store, signals, m1);
  jobs.register('detection_due', async (ctx) => ({ ...(await detection.runDue(ctx)) }));
  const foreignWatch = new ForeignWatchService(platform, store, {
    ingredients: deps.ingredients ?? { list: async () => [] },
    ...deps.foreignWatch,
  });
  jobs.register('foreign_watch_due', (ctx) => foreignWatch.runDue(ctx));
  const rmps = new RmpService(platform, store, deps.m6 ? { m6: deps.m6 } : {});
  const commitments = new CommitmentService(platform, store, rmps);
  jobs.register('commitments_overdue', async (ctx) => ({
    ...(await commitments.markOverdue(ctx)),
  }));
  return {
    reference,
    scheduler,
    exposure,
    compilation,
    documents,
    notices,
    reports,
    hcRequests,
    signals,
    foreignActions,
    jobs,
    detection,
    meetings: new SafetyMeetingService(platform, store),
    foreignWatch,
    rmps,
    commitments,
    riskComms: new RiskCommunicationService(platform, store),
    dashboard: new DashboardService(platform, store),
    inspection: new InspectionPackageService(platform, store, platform.exports),
    state,
  };
}

/**
 * Abonnements de M2 (noms des consommateurs déclarés au manifeste, `M2_SUBSCRIPTIONS`). Le bus
 * garantit l'idempotence par `(consommateur, eventId)`.
 */
export function registerM2Subscriptions(
  platform: M2Platform,
  services: M2Services,
  store: M2Store,
): void {
  registerM6Receipts(platform, store);
  registerM2Consumers(platform, store, services.signals);
  platform.events.subscribe(
    'm2.din_status_schedule',
    corePresentationDinStatusChanged,
    async (evt, tctx) => {
      await services.scheduler.onDinStatusChanged(tctx, {
        presentationId: evt.payload.presentationId as UUID,
        from: evt.payload.from,
        to: evt.payload.to,
      });
    },
  );
  platform.events.subscribe(
    'm2.document_status',
    coreDocumentVersionStatusChanged,
    async (evt, tctx) => {
      if (evt.payload.module !== 'm2' || evt.payload.to !== 'signed') return;
      await services.reports.onDocumentSigned(
        tctx,
        evt.payload.documentId as UUID,
        evt.payload.versionId as UUID,
        evt.payload.hashSha256,
      );
    },
  );
  platform.events.subscribe(
    'm2.meddra_version_activated',
    icsrMeddraVersionActivated,
    async (evt) => {
      services.state.meddraVersion = evt.payload.version;
    },
  );
  platform.events.subscribe(
    'm2.literature_period_summary',
    literaturePeriodSummaryReady,
    async (evt) => {
      // La synthèse est relue par l'API de M3 à la compilation (même `asOf`) ; l'annonce est
      // gardée pour l'écran du rapport (« synthèse de la littérature prête »).
      services.state.literatureReady.push({
        substanceId: evt.payload.substanceId,
        from: evt.payload.from,
        to: evt.payload.to,
        documentVersionId: evt.payload.documentVersionId,
      });
    },
  );
}
