/**
 * Enregistrements de M6 (forme applicative des tables `m6_*` et de la table commune
 * `submissions`). Horodatages en `Date` (UTC) ; dates civiles en `AAAA-MM-JJ`. Les canaux sont
 * ceux de l'API (`SubmissionChannel`) : le dépôt Prisma les projette sur l'énumération
 * `M6Channel` (minuscules).
 *
 * @packageDocumentation
 */
import type {
  EntityRef,
  ModuleCode,
  SubmissionAuthority,
  SubmissionChannel,
  SubmissionStatus,
  UUID,
} from '@biovigil/contracts';
import type {
  M6AckMatchMethod,
  M6AckType,
  M6ContactRole,
  M6DeliveryMode,
  M6DossierIdRequestStatus,
  M6OutageSource,
  M6ReconciliationAnomalyCode,
  M6RulesetCode,
  M6Severity,
  M6DossierFormat,
  M6DossierKind,
  M6DossierStatus,
  M6E2bAckCode,
  M6EnrollmentKind,
  M6EnrollmentStatus,
  M6Environment,
  M6PackageStatus,
  M6ProofKind,
  M6TransmissionStatus,
} from '@biovigil/contracts/m6';

/** Ligne de la table commune `submissions` (propriété fonctionnelle M6). */
export interface SubmissionRow {
  id: UUID;
  authority: SubmissionAuthority;
  channel: SubmissionChannel;
  payloadDocumentVersionIds: UUID[];
  dossierId?: string;
  sequence?: string;
  status: SubmissionStatus;
  sourceModule: ModuleCode;
  sourceRef: string;
  deadlineId?: UUID;
  sentAt?: Date;
  ackReceivedAt?: Date;
  hcOfficialReceiptAt?: Date;
  deemedReceiptDate?: string;
  createdAt: Date;
}

/** Demande reçue (`m6_submission_request`, idempotence INT-02). */
export interface SubmissionRequestRow {
  id: UUID;
  submissionId: UUID;
  sourceModule: ModuleCode;
  sourceRef: string;
  requestSha256: string;
  sourceEntity?: EntityRef;
  icsrMessageId?: UUID;
  submittedSignatureId?: UUID;
  deliveryMode: M6DeliveryMode;
  requestedById: UUID;
  createdAt: Date;
}

/** Dossier (`m6_dossier`). */
export interface DossierRow {
  id: UUID;
  dossierCode: string;
  format: M6DossierFormat;
  kind: M6DossierKind;
  productId?: UUID;
  lastSequence?: number;
  nextSequence?: number;
  convertedFromId?: UUID;
  status: M6DossierStatus;
  createdAt: Date;
}

/** Paquet (`m6_submission_package`). */
export interface PackageRow {
  id: UUID;
  submissionId: UUID;
  packageVersion: number;
  dossierId?: UUID;
  format?: M6DossierFormat;
  sequence?: string;
  topLevelFolder?: string;
  regulatoryActivityType?: string;
  transactionDescription?: string;
  repRtFileRef?: string;
  repPiFileRef?: string;
  repTemplateVersion?: string;
  zipRef?: string;
  tarGzRef?: string;
  archiveSha256?: string;
  manifestSha256?: string;
  totalBytes: number;
  fileCount: number;
  status: M6PackageStatus;
  manifestDocumentVersionId?: UUID;
  signatureId?: UUID;
  lockedAt?: Date;
  createdById: UUID;
  createdAt: Date;
}

/** Fichier d'un paquet (`m6_package_file`). */
export interface PackageFileRow {
  id: UUID;
  packageId: UUID;
  relativePath: string;
  fileName: string;
  bytes: number;
  sha256: string;
  md5: string;
  mime: string;
  fileRef?: string;
  sourceDocumentVersionId?: UUID;
  pdfVersion?: string;
  pageCount?: number;
  hasBookmarks?: boolean;
  isSearchable?: boolean;
}

/** Transmission (`m6_transmission`). */
export interface TransmissionRow {
  id: UUID;
  submissionId: UUID;
  packageId?: UUID;
  dossierId?: UUID;
  channel: SubmissionChannel;
  environment: M6Environment;
  mode: M6DeliveryMode;
  attempt: number;
  idempotencyKey: string;
  status: M6TransmissionStatus;
  queuedAt: Date;
  sentAt?: Date;
  messageId?: string;
  mic?: string;
  e2bBatchNumber?: string;
  coreId?: string;
  hcOfficialReceiptAt?: Date;
  deemedReceiptDate?: string;
  lastErrorCode?: string;
  nextRetryAt?: Date;
  initiatedById: UUID;
  fallbackOfId?: UUID;
  outageId?: UUID;
  /** Pièce générée (`.eml`, page de garde de télécopie), objet WORM. */
  artifactRef?: string;
  artifactSha256?: string;
}

/** Accusé (`m6_acknowledgement`). */
export interface AcknowledgementRow {
  id: UUID;
  transmissionId?: UUID;
  type: M6AckType;
  receivedAt: Date;
  rawRef: string;
  rawSha256: string;
  parsed: Record<string, string | number | boolean | null>;
  messageId?: string;
  coreId?: string;
  officialTimestamp?: Date;
  ackCode?: M6E2bAckCode;
  matchMethod?: M6AckMatchMethod;
  matchedById?: UUID;
}

/** Preuve d'envoi (`m6_delivery_proof`). */
export interface DeliveryProofRow {
  id: UUID;
  transmissionId: UUID;
  kind: M6ProofKind;
  fileRef: string;
  sha256: string;
  confirmationNumber?: string;
  capturedAt: Date;
  capturedById: UUID;
}

/** Démarche externe (`m6_external_enrollment`). */
export interface EnrollmentRow {
  id: UUID;
  kind: M6EnrollmentKind;
  environment?: M6Environment;
  status: M6EnrollmentStatus;
  ownerPersonId?: UUID;
  startedAt?: Date;
  testPassedAt?: Date;
  productionAt?: Date;
  expiresAt?: Date;
  evidenceDocumentIds: UUID[];
  notes?: string;
}

/** Configuration de canal (`m6_channel_config`). */
export interface ChannelConfigRow {
  id: UUID;
  channel: SubmissionChannel;
  authority: SubmissionAuthority;
  environment: M6Environment;
  mode: M6DeliveryMode;
  enabled: boolean;
  endpointUrl?: string;
  as2LocalId?: string;
  as2PartnerId?: string;
  routingHeaders?: Record<string, string>;
  certificateId?: UUID;
  partnerCertificateId?: UUID;
  validationRecordId?: string;
  /** Destinataires (courriels, télécopieurs) : vides par défaut, validés (M6-17, M6-19). */
  recipients?: { emails?: string[]; faxNumbers?: string[] };
  /** URL du portail (assistance, M6-18) : vide par défaut. */
  portalUrl?: string;
  approvedById?: UUID;
  approvedAt?: Date;
  qaApprovedById?: UUID;
  qaApprovedAt?: Date;
  healthStatus: string;
}

/** Certificat (`m6_certificate` ; la clé privée reste dans le coffre). */
export interface CertificateRow {
  id: UUID;
  purpose: string;
  environment: M6Environment;
  subjectDn: string;
  issuerDn: string;
  serialNumber: string;
  fingerprintSha256: string;
  notBefore: Date;
  notAfter: Date;
  keyVaultRef?: string;
  publicCertRef: string;
  status: string;
}

/** Profil de l'entreprise (`m6_company_profile`). */
export interface CompanyProfileRow {
  id: UUID;
  organizationId: UUID;
  hcCompanyId?: string;
  repCoDocumentVersionId?: UUID;
  repCoLastSentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Contact réglementaire (`m6_regulatory_contact` ; coordonnées : PII professionnelles). */
export interface ContactRow {
  id: UUID;
  companyProfileId: UUID;
  personId?: UUID;
  role: M6ContactRole;
  authority?: SubmissionAuthority;
  fullName: string;
  email: string;
  phone?: string;
  fax?: string;
  validFrom: Date;
  validTo?: Date;
  deletedAt?: Date;
  deletedReason?: string;
}

/** Demande de numéro de dossier (`m6_dossier_id_request`). */
export interface DossierIdRequestRow {
  id: UUID;
  productId?: UUID;
  plannedFilingDate: string;
  requestDocVersionId?: UUID;
  sentSubmissionId?: UUID;
  assignedDossierId?: UUID;
  status: M6DossierIdRequestStatus;
  createdAt: Date;
}

/** Exécution d'un jeu de règles (`m6_validation_run`). */
export interface ValidationRunRow {
  id: UUID;
  packageId: UUID;
  rulesetCode: M6RulesetCode;
  rulesetVersion: string;
  startedAt: Date;
  finishedAt?: Date;
  errorCount: number;
  warningCount: number;
  result: 'pass' | 'fail';
  reportDocumentVersionId?: UUID;
}

/** Constat de validation (`m6_validation_finding`). */
export interface ValidationFindingRow {
  id: UUID;
  runId: UUID;
  ruleCode: string;
  severity: M6Severity;
  filePath?: string;
  messageKey: string;
  messageParams?: Record<string, string | number>;
  acceptedById?: UUID;
  acceptedReason?: string;
}

/** Panne de canal (`m6_channel_outage`). */
export interface OutageRow {
  id: UUID;
  channel: SubmissionChannel;
  authority?: SubmissionAuthority;
  startedAt: Date;
  endedAt?: Date;
  source: M6OutageSource;
  declaredById: UUID;
  description: string;
  externalRef?: string;
}

/** Version d'un modèle REP observée (`m6_rep_version_observation`). */
export interface RepVersionRow {
  id: UUID;
  template: 'co' | 'rt' | 'pi';
  version: string;
  observedAt: Date;
  source: 'seed' | 'watch' | 'manual';
  sourceSha256?: string;
  changed: boolean;
  taskId?: UUID;
}

/** Rapprochement (`m6_reconciliation`). */
export interface ReconciliationRow {
  id: UUID;
  runAt: Date;
  periodFrom: Date;
  periodTo: Date;
  checkedCount: number;
  anomalies: { transmissionId: UUID; code: M6ReconciliationAnomalyCode }[];
  reviewedById?: UUID;
  reviewedAt?: Date;
  reviewSignatureId?: UUID;
}
