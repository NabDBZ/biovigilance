/**
 * Enregistrements du domaine M1, alignés sur `packages/db/schema/m1-icsr.prisma` (camelCase,
 * instants ISO UTC, PII en `Uint8Array` chiffré). Les services manipulent ces formes ; le dépôt les
 * persiste (mémoire en test, Prisma en production).
 *
 * @packageDocumentation
 */
import type { IsoInstant, UUID } from '@biovigil/contracts';
import type {
  ActionTaken,
  AgeGroup,
  AgeUnit,
  CaseStatus,
  CausalityMethod,
  Destination,
  DrugRole,
  IntakeChannel,
  IntakeStatus,
  Outcome,
  Rechallenge,
  ReportType,
  ReporterQualification,
  Sex,
  SourceNature,
  SpecialSituation,
  VersionKind,
  VersionStatus,
} from '@biovigil/contracts/m1';

/** Critère minimal enregistré (sans PII). */
export interface StoredCriterion {
  met: boolean;
  metAt?: IsoInstant;
  /** Instant retenu pour le jour 0 (connaissance par Biomed ou par la partie mandatée). */
  knownAt?: IsoInstant;
  evidenceAttachmentId?: UUID;
  note?: string;
}

/** Les 4 critères minimaux. */
export interface StoredCriteria {
  reporter?: StoredCriterion;
  patient?: StoredCriterion;
  suspectProduct?: StoredCriterion;
  event?: StoredCriterion;
}

/** `icsr_intake`. */
export interface IntakeRecord {
  id: UUID;
  intakeNumber: string;
  channel: IntakeChannel;
  sourceNature: SourceNature;
  status: IntakeStatus;
  statusReason?: string;
  receivedAt: IsoInstant;
  receivedByUserId?: UUID;
  awarenessPartyOrgId: UUID;
  partnerReceivedAt?: IsoInstant;
  minimumCriteria: StoredCriteria;
  day0At?: IsoInstant;
  externalRef?: string;
  externalRefType?: string;
  rawAttachmentId?: UUID;
  summaryFree?: Uint8Array;
  specialSituations: SpecialSituation[];
  exclusionRationale?: string;
  caseId?: UUID;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
}

/** `icsr_case`. */
export interface CaseRecord {
  id: UUID;
  caseNumber: string;
  safetyReportId: string;
  worldwideUid: string;
  firstSender: 1 | 2;
  status: CaseStatus;
  reportType: ReportType;
  sourceNature: SourceNature;
  initialReceiptAt: IsoInstant;
  day0At: IsoInstant;
  isDomestic: boolean;
  occurrenceCountry?: string;
  primarySourceCountry?: string;
  isSerious: boolean;
  isUnexpectedAnySuspect: boolean;
  isControlledSubstance: boolean;
  licensorPartnerId?: UUID;
  cvAerNumber?: string;
  duplicateOfCaseId?: UUID;
  currentVersionId?: UUID;
  closedAt?: IsoInstant;
  closureReason?: string;
  nullifiedAt?: IsoInstant;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
}

/** `icsr_case_version`. */
export interface VersionRecord {
  id: UUID;
  caseId: UUID;
  versionNo: number;
  kind: VersionKind;
  status: VersionStatus;
  latestInfoAt: IsoInstant;
  significantNewInfo: boolean;
  /** `undefined` si et seulement si `kind = amendment` (REQ-M1-015). */
  day0At?: IsoInstant;
  changeSummary: string;
  nullificationReason?: string;
  meddraVersion: string;
  rsiVersionId?: UUID;
  snapshot?: unknown;
  snapshotSha256?: string;
  reviewSignatureId?: UUID;
  approvalSignatureId?: UUID;
  lockedAt?: IsoInstant;
  createdById: UUID;
  createdAt: IsoInstant;
}

/** `icsr_reporter` (PII chiffrées). */
export interface ReporterRecord {
  id: UUID;
  seq: number;
  title?: Uint8Array;
  givenName?: Uint8Array;
  familyName?: Uint8Array;
  nameHmac?: string;
  organisation?: string;
  department?: string;
  street?: Uint8Array;
  city?: string;
  province?: string;
  postcode?: Uint8Array;
  phone?: Uint8Array;
  email?: Uint8Array;
  country?: string;
  qualification: ReporterQualification;
  isPrimaryForRegulatory: boolean;
  consentToContact?: boolean;
  preferredLanguage?: string;
}

/** Terme MedDRA codé. */
export interface CodedTerm {
  meddraVersion: string;
  lltCode: number;
  ptCode?: number;
  primarySocCode?: number;
}

/** `icsr_patient` (PII chiffrées) et ses lignes. */
export interface PatientRecord {
  id: UUID;
  initials?: Uint8Array;
  initialsHmac?: string;
  recordNumbers?: Uint8Array;
  hasRecordNumber: boolean;
  birthDate?: Uint8Array;
  birthDateHmac?: string;
  ageAtOnset?: { value: number; unit: AgeUnit };
  gestationAtOnset?: { value: number; unit: string };
  ageGroup?: AgeGroup;
  weightKg?: number;
  heightCm?: number;
  sex: Sex;
  lastMenstrualDate?: Uint8Array;
  medicalHistoryText?: string;
  concomitantTherapies?: boolean;
  deathDate?: Uint8Array;
  autopsyDone?: boolean;
  parent?: Uint8Array;
  medicalHistory: {
    term: CodedTerm;
    startDate?: string;
    continuing?: boolean;
    endDate?: string;
    comments?: string;
    familyHistory: boolean;
  }[];
  pastDrugs: {
    nameAsReported: string;
    startDate?: string;
    endDate?: string;
    indication?: CodedTerm;
    reaction?: CodedTerm;
  }[];
  deathCauses: { kind: 'reported' | 'autopsy'; term: CodedTerm; freeText?: string }[];
}

/** `icsr_dosage`. */
export interface DosageRecord {
  doseValue?: number;
  doseUnit?: string;
  numberOfUnits?: number;
  intervalValue?: number;
  intervalUnit?: string;
  startDate?: string;
  endDate?: string;
  batchLot?: string;
  dosageText?: string;
  doseFormText?: string;
  doseFormTermId?: string;
  doseFormTermIdVer?: string;
  routeText?: string;
  routeTermId?: string;
  routeTermIdVer?: string;
  parentRouteTermId?: string;
}

/** `icsr_product` et ses posologies et indications. */
export interface ProductRecord {
  id: UUID;
  seq: number;
  role: DrugRole;
  isBiomedProduct: boolean;
  productPresentationId?: UUID;
  productId?: UUID;
  nameAsReported: string;
  substances: {
    name: string;
    termIdVersion?: string;
    termId?: string;
    strength?: number;
    unit?: string;
  }[];
  countryObtained?: string;
  authorisationNumber?: string;
  authorisationCountry?: string;
  mahName?: string;
  cumulativeDose?: { value: number; unit: string };
  gestationAtExposure?: { value: number; unit: string };
  actionTaken?: ActionTaken;
  additionalInfoCodes: number[];
  additionalInfoText?: string;
  dosages: DosageRecord[];
  indications: { asReported?: string; term?: CodedTerm }[];
}

/** `icsr_reaction`. */
export interface ReactionRecord {
  id: UUID;
  seq: number;
  verbatim: string;
  verbatimLanguage: string;
  translation?: string;
  meddraVersion: string;
  lltCode: number;
  ptCode: number;
  primarySocCode: number;
  termHighlighted?: number;
  seriousDeath: boolean;
  seriousLifeThreat: boolean;
  seriousHospital: boolean;
  seriousDisability: boolean;
  seriousCongenital: boolean;
  seriousOtherMedical: boolean;
  seriousnessSource: 'reporter' | 'company' | 'both';
  startDate?: string;
  endDate?: string;
  duration?: { value: number; unit: string };
  outcome: Outcome;
  medicallyConfirmed?: boolean;
  country?: string;
}

/** `icsr_causality` (référencée par numéros de séquence produit et réaction). */
export interface CausalityRecord {
  productSeq: number;
  reactionSeq: number;
  source: 'reporter' | 'company' | 'regulator';
  method: CausalityMethod;
  result: string;
  reasonablePossibility: boolean;
  onsetFromStart?: { value: number; unit: string };
  onsetFromLastDose?: { value: number; unit: string };
  rechallenge?: Rechallenge;
  dechallenge?: 'positive' | 'negative' | 'unknown' | 'na';
  assessedById?: UUID;
  assessedAt?: IsoInstant;
}

/** `icsr_narrative`. */
export interface NarrativeRecord {
  documentVersionId?: UUID;
  narrativeEn: string;
  narrativeFr?: string;
  reporterComments?: string;
  senderDiagnosis: CodedTerm[];
  senderComments?: string;
}

/** `icsr_study`. */
export interface StudyRecord {
  registrations: { number: string; country: string }[];
  studyName?: string;
  sponsorStudyNo?: string;
  studyTypeCode?: number;
  programType?: 'psp' | 'market_research' | 'nis';
}

/** `icsr_case_flag`. */
export interface FlagRecord {
  situation: SpecialSituation;
  m4NotifiedAt?: IsoInstant;
}

/** `icsr_expectedness`. */
export interface ExpectednessRecord {
  productSeq: number;
  reactionSeq: number;
  rsiId: UUID;
  systemProposal: boolean;
  expected: boolean;
  rationale?: string;
  assessedById: UUID;
  assessedAt: IsoInstant;
}

/** `icsr_reportability_decision`. */
export interface DecisionRecord {
  id: UUID;
  destination: Destination;
  partnerId?: UUID;
  required: boolean;
  ruleCode?: string;
  ruleSetVersion: string;
  rationale: string;
  deadlineId?: UUID;
  decidedById: UUID;
  decidedAt: IsoInstant;
}

/** Sections cliniques d'une version (copie à l'écriture). */
export interface VersionSections {
  reporters: ReporterRecord[];
  patient?: PatientRecord;
  products: ProductRecord[];
  reactions: ReactionRecord[];
  tests: Record<string, unknown>[];
  causalities: CausalityRecord[];
  narrative?: NarrativeRecord;
  literatureRefs: { citation: string; doi?: string; m3ArticleId?: UUID; attachmentId?: UUID }[];
  study?: StudyRecord;
  attachments: { attachmentId: UUID; documentTitle: string; includeInE2b: boolean }[];
  flags: FlagRecord[];
  expectedness: ExpectednessRecord[];
  decisions: DecisionRecord[];
}

/** Sections vides. */
export function emptySections(): VersionSections {
  return {
    reporters: [],
    products: [],
    reactions: [],
    tests: [],
    causalities: [],
    literatureRefs: [],
    attachments: [],
    flags: [],
    expectedness: [],
    decisions: [],
  };
}

/** `icsr_reference_safety_info` + `icsr_rsi_term`. */
export interface RsiRecord {
  id: UUID;
  productId: UUID;
  documentVersionId: UUID;
  effectiveFrom: IsoInstant;
  effectiveTo?: IsoInstant;
  meddraVersion: string;
  status: 'draft' | 'active' | 'retired';
  approvedSignatureId?: UUID;
  activatedAt?: IsoInstant;
  createdAt: IsoInstant;
  terms: { ptCode: number; qualifier?: string; fatalListed: boolean }[];
}

/** `icsr_sdea_terms` (conditions d'échange avec un concédant). */
export interface SdeaTermsRecord {
  id: UUID;
  partnerId: UUID;
  agreementDocumentId: UUID;
  effectiveFrom: IsoInstant;
  effectiveTo?: IsoInstant;
  productIds: UUID[];
  inboundSeriousDays: number;
  inboundNonSeriousDays: number;
  outboundSeriousDays: number;
  outboundNonSeriousDays: number;
  dayType: 'calendar' | 'business';
  exchangeFormat: 'e2b_r3' | 'e2b_r2' | 'cioms' | 'line_listing';
  literatureOwner: 'biomed' | 'partner';
  foreignCasesScope: string;
  reconciliationFrequency: 'monthly' | 'quarterly';
}
