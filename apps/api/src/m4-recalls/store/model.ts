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
}

/** Nom d'une table de M4. */
export type M4TableName = keyof M4Tables;
