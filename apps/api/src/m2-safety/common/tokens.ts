/**
 * Jetons d'injection Nest des services de M2.
 *
 * @packageDocumentation
 */
export const M2_TOKENS = {
  platform: 'biovigil:m2:Platform',
  store: 'biovigil:m2:Store',
  services: 'biovigil:m2:Services',
  reference: 'biovigil:m2:ReferenceService',
  scheduler: 'biovigil:m2:AsrScheduler',
  exposure: 'biovigil:m2:ExposureService',
  compilation: 'biovigil:m2:CompilationService',
  documents: 'biovigil:m2:ReportDocumentService',
  reports: 'biovigil:m2:ReportWorkflowService',
  notices: 'biovigil:m2:SignificantChangeService',
  hcRequests: 'biovigil:m2:HcRequestService',
  signals: 'biovigil:m2:SignalService',
  foreignActions: 'biovigil:m2:ForeignActionService',
  jobs: 'biovigil:m2:JobsService',
  detection: 'biovigil:m2:DetectionService',
  meetings: 'biovigil:m2:SafetyMeetingService',
  foreignWatch: 'biovigil:m2:ForeignWatchService',
  rmps: 'biovigil:m2:RmpService',
  commitments: 'biovigil:m2:CommitmentService',
  riskComms: 'biovigil:m2:RiskCommunicationService',
  dashboard: 'biovigil:m2:DashboardService',
  inspection: 'biovigil:m2:InspectionPackageService',
} as const;
