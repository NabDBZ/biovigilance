/**
 * Assemblage des services de domaine de M4 et branchement des abonnements aux événements des
 * autres modules (déclarés au manifeste, 04 §3.2 règle 3).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { ComplaintService } from './complaints/complaint.service.js';
import type { M4NumberAllocator } from './common/numbering.js';
import type { M4Platform } from './common/platform.js';
import { registerM4Subscriptions } from './subscriptions.js';
import type { M4Store } from './store/store.js';
import { HhaService } from './hha/hha.service.js';
import { RecallService } from './recalls/core/recall.service.js';
import { ConsigneeService } from './recalls/consignees/consignee.service.js';
import { RecallCloseoutService } from './recalls/closeout/closeout.service.js';
import { RsdIncidentService } from './rsd/incidents/incident.service.js';
import { M4DocumentDataService } from './documents/document-data.service.js';
import { ShortageService } from './shortages/core/shortage.service.js';
import { ShortageForecastService } from './shortages/forecast/forecast.service.js';
import { DestructionService } from './rsd/destruction/destruction.service.js';
import { RsdRegisterService } from './rsd/registers/registers.service.js';
import { RsdMonthlyService } from './rsd/monthly/monthly.service.js';
import { ReturnService } from './returns/return.service.js';
import { ImportService } from './imports/import.service.js';
import { M4DashboardService } from './dashboard/dashboard.service.js';
import { M4JobsService } from './jobs/jobs.service.js';
import { StakeholderNoticeService } from './shortages/notices/stakeholder.service.js';

/** Dépendances de l'assemblage. */
export interface M4ServiceDeps {
  platform: M4Platform;
  store: M4Store;
  numbers: M4NumberAllocator;
  /** Contexte système (consommateurs, accusés par lien unique). */
  systemContext?: () => RequestContext;
  /** Abonnements aux événements (défaut : branchés). */
  subscribe?: boolean;
}

/** Traitement d'un envoi consigné par M6 ; `true` si la soumission a été reconnue. */
export type M4SubmissionSentHandler = (
  tctx: TxRequestContext,
  submissionId: UUID,
  sentAt: string,
) => Promise<boolean>;

/** Services de M4. */
export interface M4Services {
  /** Domaines qui suivent leurs soumissions (rappels, incidents RSD, rapports mensuels…). */
  submissionHandlers(): M4SubmissionSentHandler[];
  complaints: ComplaintService;
  hha: HhaService;
  recalls: RecallService;
  consignees: ConsigneeService;
  closeout: RecallCloseoutService;
  rsd: RsdIncidentService;
  documents: M4DocumentDataService;
  shortages: ShortageService;
  forecast: ShortageForecastService;
  destructions: DestructionService;
  registers: RsdRegisterService;
  monthly: RsdMonthlyService;
  returns: ReturnService;
  imports: ImportService;
  dashboard: M4DashboardService;
  /** Tâches de fond appelées par le travailleur (lot M4-24). */
  jobs: M4JobsService;
  /** Avis aux parties prenantes (REQ-M4-035). */
  notices: StakeholderNoticeService;
}

/** Construit les services de M4. */
export function createM4Services(deps: M4ServiceDeps): M4Services {
  const { platform, store, numbers } = deps;
  const complaints = new ComplaintService(platform, store, numbers);
  const hha = new HhaService(platform, store, numbers, complaints);
  const recalls = new RecallService(platform, store, numbers);
  hha.recallFactory = (tctx, h, d) => recalls.createFromHha(tctx, h, d);
  hha.recallIdFor = async (hhaId) => (await store.find('m4Recall', { hhaId }))[0]?.id ?? null;
  const consignees = new ConsigneeService(platform, store);
  if (deps.systemContext) consignees.systemContext = deps.systemContext;
  const closeout = new RecallCloseoutService(platform, store, recalls);
  const rsd = new RsdIncidentService(platform, store, numbers);
  const shortages = new ShortageService(platform, store, numbers);
  const destructions = new DestructionService(platform, store, numbers);
  const monthly = new RsdMonthlyService(platform, store);
  const forecast = new ShortageForecastService(platform, store);
  const returns = new ReturnService(platform, store, numbers, rsd);
  closeout.recovery = {
    returnedByLot: (id, tctx) => returns.returnedByLot(id, tctx),
    destroyedByLot: (id, tctx) => destructions.destroyedByLot(id, tctx),
  };
  // Plainte « substance désignée » au triage : incident RSD lié, même jour 0 (§3.1 A-2).
  complaints.rsdHook = async (tctx, c) =>
    (
      await rsd.createInTx(tctx, {
        facilityLicenceId: platform.options.defaultFacilityLicenceId,
        knowledgeAt: c.receivedAt,
        type: 'undetermined',
        description: `Plainte qualité ${c.number} (substance désignée). Aucune PII : voir la plainte.`,
        complaintId: c.id,
        lines: [],
        backdatedReason: 'jour 0 = réception de la plainte',
      } as unknown as Parameters<typeof rsd.createInTx>[1])
    ).id;
  const services: M4Services = {
    complaints,
    closeout,
    hha,
    recalls,
    consignees,
    rsd,
    documents: new M4DocumentDataService(platform, store),
    shortages,
    forecast,
    destructions,
    registers: new RsdRegisterService(platform, store),
    monthly,
    returns,
    imports: new ImportService(platform, store, shortages),
    dashboard: new M4DashboardService(platform, store),
    jobs: new M4JobsService(platform, store, { consignees, forecast, monthly }),
    notices: new StakeholderNoticeService(platform, store),
    submissionHandlers: () => [
      (tctx, id, at) => recalls.onSubmissionSent(tctx, id, at),
      (tctx, id, at) => rsd.onSubmissionSent(tctx, id, at),
      (tctx, id, at) => shortages.onSubmissionSent(tctx, id, at),
      (tctx, id, at) => monthly.onSubmissionSent(tctx, id, at),
    ],
  };
  if (deps.subscribe !== false) registerM4Subscriptions(platform, store, services);
  return services;
}
