/**
 * Jetons d'injection Nest de M6.
 *
 * @packageDocumentation
 */

/** Jetons d'injection de M6. */
export const M6_TOKENS = {
  platform: 'biovigil:m6:Platform',
  store: 'biovigil:m6:Store',
  options: 'biovigil:m6:Options',
  enrollments: 'biovigil:m6:EnrollmentService',
  submissions: 'biovigil:m6:SubmissionService',
  transport: 'biovigil:m6:As2Transport',
  transmissions: 'biovigil:m6:TransmissionService',
  acks: 'biovigil:m6:AckService',
  certificates: 'biovigil:m6:CertificateService',
  packages: 'biovigil:m6:PackageService',
  manual: 'biovigil:m6:ManualTransmissionService',
  inbound: 'biovigil:m6:InboundAs2Service',
  cvp: 'biovigil:m6:CvpChannel',
  profile: 'biovigil:m6:ProfileService',
  dossiers: 'biovigil:m6:DossierService',
  rep: 'biovigil:m6:RepXmlService',
  validation: 'biovigil:m6:ValidationService',
  offCesg: 'biovigil:m6:OffCesgChannelService',
  channelConfig: 'biovigil:m6:ChannelConfigService',
  outages: 'biovigil:m6:OutageService',
  reconciliation: 'biovigil:m6:ReconciliationService',
  journal: 'biovigil:m6:JournalService',
  board: 'biovigil:m6:BoardService',
  dashboard: 'biovigil:m6:DashboardService',
  repWatch: 'biovigil:m6:RepWatchService',
} as const;
