/**
 * Assemblage des services de domaine de M6 (utilisé par le module Nest et par le banc d'essai).
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import type { As2Transport, EmailTransport, FaxTransport } from '@biovigil/gateway';
import { AckService } from './acknowledgements/ack.service.js';
import { CertificateService } from './certificates/certificate.service.js';
import { InboundAs2Service } from './inbound/inbound.service.js';
import { CvpChannelService } from './cvp/cvp.service.js';
import { ManualTransmissionService } from './transmissions/manual/manual.service.js';
import { PackageService } from './transmissions/manual/package.service.js';
import { validateM6Options, type M6ModuleOptions } from './common/options.js';
import type { M6Platform } from './common/platform.js';
import { EnrollmentService } from './enrollments/enrollment.service.js';
import type { M6Store } from './store/store.js';
import { SubmissionService } from './submissions/submission.service.js';
import { TransmissionService } from './transmissions/transmission.service.js';
import { ProfileService } from './profile/profile.service.js';
import { DossierService } from './dossiers/dossier.service.js';
import { RepXmlService } from './packages/rep.service.js';
import { ValidationService } from './packages/validation.service.js';
import { biovigilRuleset } from './packages/biovigil-rules.js';
import { ectdRuleset, nonEctdRuleset } from './packages/hc-rules.js';
import { pdfRuleset } from './packages/pdf-rules.js';
import { BoardService } from './dashboard/board.service.js';
import { RepWatchService } from './watch/rep-watch.service.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { JournalService, type JournalRenderer } from './journal/journal.service.js';
import { ReconciliationService } from './reconciliation/reconciliation.service.js';
import { M6DeadlineService } from './deadlines/deadlines.service.js';
import { registerM6Subscriptions } from './deadlines/subscriptions.js';
import { OutageService } from './outages/outage.service.js';
import { OffCesgChannelService } from './channels/off-cesg.service.js';
import { ChannelConfigService } from './channels/channel-config.service.js';
import type { PackageRuleset } from './packages/validator.js';

/** Dépendances de l'assemblage. */
export interface M6ServiceDeps {
  platform: M6Platform;
  store: M6Store;
  options?: M6ModuleOptions;
  /** Transport AS2 (absent : aucun envoi direct, tout passe en mode paquet). */
  transport?: As2Transport;
  /** Transport courriel (absent : désactivé, aucun envoi réel, QO-52). */
  emailTransport?: EmailTransport;
  faxTransport?: FaxTransport;
  journalRenderer?: JournalRenderer;
  /** Faux : aucun abonnement au bus (essais). */
  subscribe?: boolean;
  /** Contexte du système (travailleur, récepteur AS2). */
  systemContext: () => RequestContext;
}

/** Services de M6. */
export interface M6Services {
  enrollments: EnrollmentService;
  submissions: SubmissionService;
  transmissions: TransmissionService;
  acks: AckService;
  certificates: CertificateService;
  inbound: InboundAs2Service;
  cvp: CvpChannelService;
  packages: PackageService;
  manual: ManualTransmissionService;
  profile: ProfileService;
  dossiers: DossierService;
  rep: RepXmlService;
  validation: ValidationService;
  offCesg: OffCesgChannelService;
  channelConfig: ChannelConfigService;
  outages: OutageService;
  deadlineService: M6DeadlineService;
  reconciliation: ReconciliationService;
  journal: JournalService;
  board: BoardService;
  dashboard: DashboardService;
  repWatch: RepWatchService;
}

/** Construit les services de M6. */
export function createM6Services(deps: M6ServiceDeps): M6Services {
  const options = validateM6Options(deps.options ?? {});
  const enrollments = new EnrollmentService(deps.platform, deps.store);
  const submissions = new SubmissionService(deps.platform, deps.store, enrollments);
  const transmissions = new TransmissionService(
    deps.platform,
    deps.store,
    enrollments,
    deps.transport,
    options,
    deps.systemContext,
  );
  const acks = new AckService(deps.platform, deps.store);
  transmissions.onSyncMdn(async (ctx, _t, result) => {
    if (result.syncMdn) await acks.ingestMdn(ctx, result.syncMdn.mdn, result.syncMdn.raw);
  });
  const certificates = new CertificateService(deps.platform, deps.store, deps.systemContext);
  const inbound = new InboundAs2Service(deps.platform, acks, deps.transport, deps.systemContext);
  const cvp = new CvpChannelService(deps.platform, deps.store, transmissions);
  const rep = new RepXmlService(deps.platform, deps.store, options);
  const rulesets: PackageRuleset[] = [
    biovigilRuleset,
    nonEctdRuleset(deps.platform, rep, options),
    ectdRuleset(deps.platform, rep),
    pdfRuleset,
  ];
  const packages = new PackageService(deps.platform, deps.store, rulesets);
  const validation = new ValidationService(deps.platform, deps.store, rulesets);
  const manual = new ManualTransmissionService(deps.platform, deps.store, acks);
  const profile = new ProfileService(deps.platform, deps.store, options);
  const dossiers = new DossierService(deps.platform, deps.store);
  const offCesg = new OffCesgChannelService(
    deps.platform,
    deps.store,
    deps.emailTransport,
    deps.faxTransport,
  );
  transmissions.onManual({
    prepare: (tctx, t) => offCesg.prepare(tctx, t),
    after: async (ctx, id) => (await offCesg.trySendEmail(ctx, id)) || offCesg.trySendFax(ctx, id),
  });
  const channelConfig = new ChannelConfigService(deps.platform, deps.store);
  const outages = new OutageService(deps.platform, deps.store, transmissions);
  const deadlineService = new M6DeadlineService(deps.platform, deps.store);
  for (const s of [submissions, acks, manual, offCesg]) s.setDeadlineHooks(deadlineService);
  if (deps.subscribe !== false) registerM6Subscriptions(deps.platform, deadlineService);
  const reconciliation = new ReconciliationService(deps.platform, deps.store);
  const journal = new JournalService(deps.platform, deps.store, deps.journalRenderer);
  return {
    deadlineService,
    board: new BoardService(deps.platform, deps.store),
    dashboard: new DashboardService(deps.platform, deps.store),
    repWatch: new RepWatchService(deps.platform, deps.store),
    reconciliation,
    journal,
    outages,
    channelConfig,
    offCesg,
    rep,
    validation,
    profile,
    dossiers,
    enrollments,
    submissions,
    transmissions,
    acks,
    certificates,
    inbound,
    cvp,
    packages,
    manual,
  };
}
