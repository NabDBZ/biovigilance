/**
 * Lignes des tables de M4 : mêmes champs que les modèles Prisma `packages/db/schema/m4_*.prisma`.
 * Horodatages en ISO UTC (`Iso`), dates locales `AAAA-MM-JJ` (`Day`), décimaux (18,6) en chaîne
 * (`Dec`). Les champs `/// PII` contiennent le chiffré (base64) produit par `PiiCrypto`.
 *
 * @packageDocumentation
 */
import type { JsonValue, UUID } from '@biovigil/contracts';

/** Instant ISO 8601 (UTC). */
export type Iso = string;
/** Date locale `AAAA-MM-JJ`. */
export type Day = string;
/** Décimal en chaîne. */
export type Dec = string;

// ───────────────────────────── Imports (M4-01) ─────────────────────────────

export interface ImportBatchRow {
  id: UUID;
  kind: string;
  source: string;
  schemaVersion: string;
  fileRef: string | null;
  sha256: string;
  periodStart: Iso;
  periodEnd: Iso;
  periodClosed: boolean;
  facilityLicenceId: UUID | null;
  rowCount: number;
  errorCount: number;
  warningCount: number;
  status: string;
  submittedById: UUID;
  acceptedById: UUID | null;
  acceptedAt: Iso | null;
  supersedesId: UUID | null;
  receivedAt: Iso;
}

export interface ImportErrorRow {
  id: UUID;
  batchId: UUID;
  rowNumber: number;
  field: string | null;
  code: string;
  severity: string;
  message: string;
}

export interface CustomerRow {
  id: UUID;
  externalId: string;
  type: string;
  legalName: string;
  address: string;
  province: string;
  rsdLicenceNumber: string | null;
  professionalLicenceNo: string | null;
  contactName: string | null;
  contactEmail: string | null;
  recallContactEmail: string | null;
  ramqWholesaler: boolean;
  lastVerifiedAt: Iso | null;
  active: boolean;
  deletedAt: Iso | null;
  deletedReason: string | null;
}

export interface LotRow {
  id: UUID;
  productPresentationId: UUID;
  lotNumber: string;
  manufacturedAt: Day | null;
  expiresAt: Day;
  licensorPartnerId: UUID | null;
  qtyManufacturedOrImported: number | null;
}

export interface StockMovementRow {
  id: UUID;
  batchId: UUID;
  erpMovementId: string;
  type: string;
  occurredAt: Iso;
  facilityLicenceId: UUID | null;
  lotId: UUID;
  location: string;
  qtyUnits: number;
  qtyBase: Dec | null;
  customerId: UUID | null;
  isSample: boolean;
  documentRef: string | null;
  writtenOrderRef: string | null;
  writtenOrderDate: Day | null;
  correctionOfId: UUID | null;
}

export interface InventorySnapshotRow {
  id: UUID;
  batchId: UUID | null;
  facilityLicenceId: UUID | null;
  asOf: Iso;
  isPhysicalCount: boolean;
  countedById: UUID | null;
  verifiedById: UUID | null;
  signedDocVersionId: UUID | null;
}

export interface InventoryLineRow {
  id: UUID;
  snapshotId: UUID;
  lotId: UUID;
  location: string;
  qtyTheoretical: number | null;
  qtyPhysical: number | null;
  qtyBase: Dec | null;
}

export interface SupplyForecastRow {
  id: UUID;
  batchId: UUID;
  productPresentationId: UUID;
  licensorPartnerId: UUID;
  expectedReceiptWeek: Day;
  qtyUnits: number;
  status: string;
  delayReason: string | null;
}

export interface DemandForecastRow {
  id: UUID;
  batchId: UUID;
  productPresentationId: UUID;
  weekStart: Day;
  qtyUnits: number;
}

export interface BackorderRow {
  id: UUID;
  batchId: UUID;
  asOf: Day;
  productPresentationId: UUID;
  customerId: UUID;
  qtyUnitsBackordered: number;
  orderDate: Day;
}

// ───────────────────────────── Plaintes et ERS (M4-05, M4-06) ─────────────────────────────

export interface ComplaintRow {
  id: UUID;
  number: string;
  receivedAt: Iso;
  channel: string;
  reporterType: string;
  /** PII chiffrée. */
  reporterName: string | null;
  /** PII chiffrée. */
  reporterContact: string | null;
  productPresentationId: UUID;
  lotId: UUID | null;
  category: string;
  /** PII chiffrée (texte libre). */
  description: string;
  hasAdverseEvent: boolean;
  m1CaseId: UUID | null;
  rsdRelevant: boolean;
  rsdIncidentId: UUID | null;
  critical: boolean;
  licensorPartnerId: UUID | null;
  licensorNotifiedAt: Iso | null;
  licensorReference: string | null;
  qcResponsiblePersonId: UUID | null;
  qcForwardedAt: Iso | null;
  rootCause: string | null;
  capaRef: string | null;
  hhaId: UUID | null;
  status: string;
  closedAt: Iso | null;
  closureDocVersionId: UUID | null;
  retentionUntil: Day | null;
  /** Transfert à M1 publié (REQ-M4-019). */
  aeHandoffAt: Iso | null;
  createdAt: Iso;
  deletedAt: Iso | null;
  deletedReason: string | null;
}

export interface HhaRow {
  id: UUID;
  number: string;
  sourceType: string;
  sourceId: UUID | null;
  hazard: string;
  exposedPopulation: string;
  probability: string;
  severity: string;
  proposedClass: 'I' | 'II' | 'III' | null;
  medicalNecessity: JsonValue;
  shortageRisk: boolean;
  decision: string | null;
  decidedAt: Iso | null;
  decisionSignatureId: UUID | null;
  documentVersionId: UUID | null;
  createdAt: Iso;
}

// ───────────────────────────── Rappels (M4-07 à M4-09) ─────────────────────────────

export type RecallClass = 'I' | 'II' | 'III';

export interface RecallRow {
  id: UUID;
  number: string;
  hhaId: UUID;
  recallClass: RecallClass;
  hcAssignedClass: RecallClass | null;
  levels: string[];
  retailExclusionJustification: string | null;
  reason: string;
  problemIdentifiedAt: Iso;
  decisionAt: Iso;
  plannedStartAt: Iso;
  startedAt: Iso | null;
  plannedEndAt: Iso;
  endedAt: Iso | null;
  orderedByMinister: boolean;
  orderReceivedAt: Iso | null;
  publicCommunication: boolean;
  causesShortage: boolean;
  shortageId: UUID | null;
  hcReference: string | null;
  hcPhoneNotifiedAt: Iso | null;
  type1WaiverDocVersionId: UUID | null;
  consigneesFrozenAt: Iso | null;
  consigneesSignatureId: UUID | null;
  capaRef: string | null;
  cancelReason: string | null;
  status: string;
  closedAt: Iso | null;
  createdAt: Iso;
}

export interface RecallLotRow {
  id: UUID;
  recallId: UUID;
  lotId: UUID;
  qtyManufacturedOrImported: number;
  qtyDistributedCa: number;
  qtyExported: number;
  qtyOnHandAtDecision: number;
  distributionFrom: Day;
  distributionTo: Day | null;
  qtyReturned: number;
  qtyDestroyed: number;
  qtyConsumedOrUnrecoverable: number;
  qtyUnaccounted: number;
}

export interface RecallHcReportRow {
  id: UUID;
  recallId: UUID;
  type: string;
  deadlineId: UUID | null;
  documentVersionId: UUID;
  submissionId: UUID | null;
  sentAt: Iso | null;
  hcRequestReceivedAt: Iso | null;
  createdAt: Iso;
}

export interface ShippedLot {
  lotId: UUID;
  qtyUnits: number;
  firstShip: Day;
  lastShip: Day;
}

export interface RecallConsigneeRow {
  id: UUID;
  recallId: UUID;
  customerId: UUID;
  level: string;
  shippedByLot: ShippedLot[];
  notifiedAt: Iso | null;
  notificationChannel: string | null;
  ackToken: string | null;
  ackReceivedAt: Iso | null;
  response: string | null;
  qtyReportedOnHand: number | null;
  qtyReturned: number;
  followUpCount: number;
  lastFollowUpAt: Iso | null;
  returnFormAttachmentId: UUID | null;
}

export interface RecallCommunicationRow {
  id: UUID;
  recallId: UUID;
  audience: string;
  language: string;
  documentVersionId: UUID;
  copySentToHcAt: Iso | null;
  sentAt: Iso | null;
}

export interface EffectivenessCheckRow {
  id: UUID;
  recallId: UUID;
  performedAt: Iso;
  performedById: UUID;
  method: string;
  consigneesTotal: number;
  notified: number;
  responded: number;
  nonResponders: number;
  result: string;
  notes: string | null;
}

export interface MockRecallRow {
  id: UUID;
  performedAt: Iso;
  lotId: UUID;
  hoursToFullTraceability: Dec;
  findings: string;
  documentVersionId: UUID;
}

// ───────────────────────────── Substances désignées (M4-14 à M4-16) ─────────────────────────────

export interface RsdIncidentRow {
  id: UUID;
  number: string;
  facilityLicenceId: UUID;
  type: string;
  knowledgeAt: Iso;
  agentDiscoveredAt: Iso | null;
  /** Jour 0 effectif (connaissance, ou découverte par le mandataire si antérieure, QO-34). */
  day0At: Iso;
  agentPartnerId: UUID | null;
  inTransit: boolean;
  carrierName: string | null;
  trackingNumber: string | null;
  counterpartyCustomerId: UUID | null;
  description: string;
  explanation: string | null;
  thresholdId: UUID | null;
  policeService: string | null;
  policeFileNumber: string | null;
  policeReportedAt: Iso | null;
  hcChannel: string | null;
  hcReportedAt: Iso | null;
  hcReference: string | null;
  hcDocumentVersionId: UUID | null;
  submissionId: UUID | null;
  rootCause: string | null;
  capaRef: string | null;
  complaintId: UUID | null;
  m1CaseId: UUID | null;
  m1IntakeId: UUID | null;
  notApplicableReason: string | null;
  decisionSignatureId: UUID | null;
  backdatedReason: string | null;
  status: string;
  closedAt: Iso | null;
  createdAt: Iso;
}

export interface RsdIncidentLineRow {
  id: UUID;
  incidentId: UUID;
  substanceId: UUID;
  lotId: UUID | null;
  qtyUnits: number;
  qtyBase: Dec;
}

export interface ExplainedLossThresholdRow {
  id: UUID;
  scope: string;
  productPresentationId: UUID | null;
  maxPercent: Dec;
  maxUnits: number | null;
  justificationDocVersionId: UUID;
  validFrom: Day;
  validTo: Day | null;
  authoredSignatureId: UUID;
  authoredById: UUID;
  approvedSignatureId: UUID | null;
  approvedAt: Iso | null;
}

// ───────────────────────────── Pénuries et cessations (M4-12, M4-13) ─────────────────────────────

export interface ShortageSignalRow {
  id: UUID;
  productPresentationId: UUID;
  computedAt: Iso;
  source: string;
  weeksOfCover: Dec;
  projectedStockoutDate: Day | null;
  inputsHash: string;
}

export interface ShortageRow {
  id: UUID;
  number: string;
  productPresentationId: UUID;
  signalId: UUID | null;
  signalAt: Iso | null;
  determinedAt: Iso | null;
  identifiedAt: Iso | null;
  /** Jour 0 retenu (signal par défaut, QO-45). */
  day0At: Iso;
  rule: string | null;
  anticipatedStartDate: Day | null;
  actualStartDate: Day | null;
  estimatedEndDate: Day | null;
  actualEndDate: Day | null;
  reasonCode: string | null;
  reasonFr: string | null;
  reasonEn: string | null;
  tier3: boolean;
  hpsReportId: string | null;
  postedAt: Iso | null;
  postingEvidenceId: UUID | null;
  recallId: UUID | null;
  dismissJustification: string | null;
  dismissSignatureId: UUID | null;
  status: string;
  createdAt: Iso;
}

export interface ShortageUpdateRow {
  id: UUID;
  shortageId: UUID;
  changeType: string;
  changeIdentifiedAt: Iso;
  postedAt: Iso | null;
  payload: JsonValue;
  postingEvidenceId: UUID | null;
}

export interface DiscontinuationRow {
  id: UUID;
  number: string;
  productPresentationId: UUID;
  decisionAt: Iso;
  decisionSignatureId: UUID;
  discontinuationDate: Day;
  reasonFr: string;
  reasonEn: string;
  hpsReportId: string | null;
  postedAt: Iso | null;
  latestExpiryDate: Day | null;
  latestExpiryLot: string | null;
  ministerNoticeSubmissionId: UUID | null;
  status: string;
}

export interface NoSaleWatchRow {
  id: UUID;
  productPresentationId: UUID;
  lastSaleAt: Day | null;
  periodEndAt: Day | null;
  alertAt: Day | null;
  noticeSubmissionId: UUID | null;
  resumedSaleAt: Day | null;
}

export interface AuthorityRequestRow {
  id: UUID;
  authority: string;
  basis: string;
  receivedAt: Iso;
  dueAt: Iso;
  entityRef: string | null;
  responseDocVersionId: UUID | null;
  submissionId: UUID | null;
}

export interface DestructionRow {
  id: UUID;
  number: string;
  facilityLicenceId: UUID;
  mode: string;
  vendorPartnerId: UUID | null;
  method: string;
  plannedAt: Iso;
  requestDocVersionId: UUID | null;
  requestSignatureId: UUID | null;
  requestSubmissionId: UUID | null;
  hcAuthorizationRef: string | null;
  authorizedAt: Iso | null;
  performedAt: Iso | null;
  performerPersonId: UUID | null;
  witness1PersonId: UUID | null;
  witness2PersonId: UUID | null;
  vendorWitnessName: string | null;
  qpPresentPersonId: UUID | null;
  declarationDocVersionId: UUID | null;
  wetInkAttachmentId: UUID | null;
  status: string;
  createdAt: Iso;
}

export interface DestructionLineRow {
  id: UUID;
  destructionId: UUID;
  lotId: UUID;
  qtyUnits: number;
  qtyBase: Dec | null;
  marketValueCad: Dec | null;
  origin: string;
  returnId: UUID | null;
  recallId: UUID | null;
}

export interface MonthlyReportRow {
  id: UUID;
  number: string;
  facilityLicenceId: UUID;
  period: string;
  isFinal: boolean;
  isNil: boolean;
  version: number;
  revisionOfId: UUID | null;
  revisionReason: string | null;
  sourceBatchIds: UUID[];
  physicalCountId: UUID | null;
  templateVersion: string;
  documentVersionId: UUID | null;
  authoredSignatureId: UUID | null;
  deadlineId: UUID | null;
  submissionId: UUID | null;
  submittedAt: Iso | null;
  status: string;
  createdAt: Iso;
}

export interface MonthlyReportLineRow {
  id: UUID;
  reportId: UUID;
  substanceId: UUID;
  productPresentationId: UUID | null;
  unit: string;
  opening: Dec;
  received: Dec;
  produced: Dec;
  sold: Dec;
  imported: Dec;
  exported: Dec;
  destroyed: Dec;
  used: Dec;
  explainedLosses: Dec;
  unexplainedOrTheft: Dec;
  closingTheoretical: Dec;
  physicalCount: Dec;
  variance: Dec;
  varianceIncidentIds: UUID[];
}

// ───────────────────────────── Retours et commandes écrites (M4-10) ─────────────────────────────

export interface WrittenOrderRow {
  id: UUID;
  number: string;
  counterpartyId: UUID;
  basis: string;
  forDestruction: boolean;
  orderDate: Day;
  signedByPersonId: UUID;
  signatureId: UUID;
  documentVersionId: UUID | null;
  lines: JsonValue;
  retentionUntil: Day;
}

export interface ReturnRow {
  id: UUID;
  number: string;
  type: string;
  customerId: UUID;
  recallId: UUID | null;
  controlled: boolean;
  writtenOrderId: UUID | null;
  authorizationNo: string | null;
  receivedAt: Iso | null;
  receivedById: UUID | null;
  qpPresentPersonId: UUID | null;
  tamperEvident: boolean | null;
  qaEvaluation: string | null;
  qaDecisionById: UUID | null;
  qaDecisionAt: Iso | null;
  disposition: string | null;
  incidentId: UUID | null;
  status: string;
  createdAt: Iso;
}

export interface ReturnLineRow {
  id: UUID;
  returnId: UUID;
  lotId: UUID;
  qtyDeclared: number;
  qtyReceived: number | null;
  discrepancy: number | null;
}

/** Tables de M4 (nom du délégué Prisma → ligne). */
export interface M4Tables {
  m4ImportBatch: ImportBatchRow;
  m4ImportError: ImportErrorRow;
  m4Customer: CustomerRow;
  m4Lot: LotRow;
  m4StockMovement: StockMovementRow;
  m4InventorySnapshot: InventorySnapshotRow;
  m4InventoryLine: InventoryLineRow;
  m4SupplyForecast: SupplyForecastRow;
  m4DemandForecast: DemandForecastRow;
  m4Backorder: BackorderRow;
  m4Complaint: ComplaintRow;
  m4HealthHazardAssessment: HhaRow;
  m4Recall: RecallRow;
  m4RecallLot: RecallLotRow;
  m4RecallHcReport: RecallHcReportRow;
  m4RecallConsignee: RecallConsigneeRow;
  m4RecallCommunication: RecallCommunicationRow;
  m4EffectivenessCheck: EffectivenessCheckRow;
  m4MockRecall: MockRecallRow;
  m4RsdIncident: RsdIncidentRow;
  m4RsdIncidentLine: RsdIncidentLineRow;
  m4ExplainedLossThreshold: ExplainedLossThresholdRow;
  m4ShortageSignal: ShortageSignalRow;
  m4Shortage: ShortageRow;
  m4ShortageUpdate: ShortageUpdateRow;
  m4Discontinuation: DiscontinuationRow;
  m4NoSaleWatch: NoSaleWatchRow;
  m4AuthorityRequest: AuthorityRequestRow;
  m4Destruction: DestructionRow;
  m4DestructionLine: DestructionLineRow;
  m4RsdMonthlyReport: MonthlyReportRow;
  m4RsdMonthlyReportLine: MonthlyReportLineRow;
  m4WrittenOrder: WrittenOrderRow;
  m4Return: ReturnRow;
  m4ReturnLine: ReturnLineRow;
}

/** Nom d'une table de M4. */
export type M4TableName = keyof M4Tables;
