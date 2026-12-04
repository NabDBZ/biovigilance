/**
 * Lignes des tables `m3_*` (`packages/db/schema/m3.prisma`) : mêmes noms de champs que le modèle
 * Prisma ; dates civiles en `IsoDate`, instants en `IsoInstant`, absence = `null`.
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant, JsonValue, UUID } from '@biovigil/contracts';
import type {
  M3AccessMode,
  M3AcquisitionChannel,
  M3Day0Basis,
  M3DedupeStatus,
  M3ExclusionCriterion,
  M3HandoffStatus,
  M3L1Decision,
  M3MissingCriterion,
  M3NotRelevantReason,
  M3OutcomeType,
  M3RunStatus,
  M3ScreenLevel,
  M3SourceCode,
  M3StrategyStatus,
  M3TermCategory,
} from '@biovigil/contracts/m3';

export interface SourceRow {
  id: UUID;
  code: M3SourceCode;
  name: string;
  accessMode: M3AccessMode;
  issn: string | null;
  importFormats: string[];
  reviewEveryDays: number | null;
  licenceId: UUID | null;
  indexedInPubmed: boolean | null;
  active: boolean;
  updatedAt: IsoInstant;
}

export interface StrategyRow {
  id: UUID;
  substanceId: UUID;
  version: number;
  status: M3StrategyStatus;
  frequencyDays: number;
  riskJustification: string | null;
  relevanceCriteria: string;
  includeClass: boolean;
  effectiveFrom: IsoDate | null;
  effectiveTo: IsoDate | null;
  documentId: UUID | null;
  approvedVersionId: UUID | null;
  authorId: UUID;
  approverId: UUID | null;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
  deletedAt: IsoInstant | null;
  deletedReason: string | null;
}

export interface TermRow {
  id: UUID;
  strategyId: UUID;
  category: M3TermCategory;
  value: string;
  language: string | null;
  createdAt: IsoInstant;
  /** Lot M3-03 : terme retiré d'un brouillon (suppression logique). */
  deletedAt: IsoInstant | null;
}

export interface QueryRow {
  id: UUID;
  strategyId: UUID;
  sourceId: UUID;
  queryText: string;
  queryHash: string;
  limits: JsonValue | null;
  createdAt: IsoInstant;
  /** Lot M3-03 : requête retirée d'un brouillon (suppression logique). */
  deletedAt: IsoInstant | null;
}

export interface RunRow {
  id: UUID;
  strategyId: UUID;
  queryId: UUID;
  sourceId: UUID;
  windowFrom: IsoDate;
  windowTo: IsoDate;
  dateField: 'edat' | 'entry_date';
  scheduledFor: IsoInstant;
  startedAt: IsoInstant | null;
  completedAt: IsoInstant | null;
  executedById: UUID | null;
  status: M3RunStatus;
  reportedCount: number | null;
  retrievedCount: number | null;
  newCount: number | null;
  duplicateCount: number | null;
  splitParentRunId: UUID | null;
  attempts: number;
  error: string | null;
  rawAttachmentId: UUID | null;
  evidenceAttachmentId: UUID | null;
  searchRecordId: UUID | null;
  countMismatchJustification: string | null;
  deadlineId: UUID | null;
  createdAt: IsoInstant;
}

export interface ArticleAuthor {
  last: string;
  fore?: string;
  affiliation?: string;
}

export interface ArticleRow {
  id: UUID;
  pmid: string | null;
  doi: string | null;
  embasePui: string | null;
  fingerprint: string;
  title: string;
  abstract: string | null;
  authors: ArticleAuthor[];
  /** PII chiffrée (octets opaques, base64 en mémoire). */
  correspondingAuthorContact: string | null;
  journal: string | null;
  /** Abréviation NLM de la revue (facultatif : notices antérieures au lot M3-17). */
  journalAbbrev?: string | null;
  pubYear: number | null;
  pubDate: string | null;
  volume?: string | null;
  issue?: string | null;
  pages?: string | null;
  language: string | null;
  publicationTypes: string[];
  isConferenceAbstract: boolean;
  retracted: boolean;
  firstRetrievedAt: IsoInstant;
  receivedByContractorAt: IsoInstant | null;
  contractorPartnerId: UUID | null;
  metadataVersion: number;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
}

export interface HitRow {
  id: UUID;
  runId: UUID;
  articleId: UUID;
  rawRecord: JsonValue;
  dedupeStatus: M3DedupeStatus;
  matchedBy: string | null;
  createdAt: IsoInstant;
}

export interface CriteriaEntry {
  patientIndex: number;
  reporter: boolean;
  patient: boolean;
  product: boolean;
  reaction: boolean;
}

export interface ScreeningRow {
  id: UUID;
  articleId: UUID;
  substanceId: UUID;
  level: M3ScreenLevel;
  reviewerId: UUID;
  decidedAt: IsoInstant;
  l1Decision: M3L1Decision | null;
  notRelevantReason: M3NotRelevantReason | null;
  rationale: string | null;
  criteriaChecklist: CriteriaEntry[] | null;
  qcSampled: boolean;
  qcReviewerId: UUID | null;
  qcDecision: M3L1Decision | null;
  qcAgree: boolean | null;
  qcAt: IsoInstant | null;
  supersededById: UUID | null;
}

export interface OutcomeRow {
  id: UUID;
  articleId: UUID;
  substanceId: UUID;
  presentationIds: UUID[];
  type: M3OutcomeType;
  patientIndex: number | null;
  patientDescriptor: string | null;
  missingCriterion: M3MissingCriterion | null;
  exclusionCriterion: M3ExclusionCriterion | null;
  presumedOwnProduct: boolean;
  day0: IsoDate | null;
  day0Basis: M3Day0Basis | null;
  day0OverrideReason: string | null;
  summary: string | null;
  meddraPtCode: number | null;
  meddraVersion: string | null;
  proposedById: UUID;
  confirmedById: UUID | null;
  confirmedAt: IsoInstant | null;
  handoffStatus: M3HandoffStatus | null;
  m1CaseId: UUID | null;
  m2SignalId: UUID | null;
  /** Lot M3-10 : intake M1 (DC-M3-01). */
  m1IntakeId: UUID | null;
  handoffAttempts: number;
  handoffError: string | null;
  handedOffAt: IsoInstant | null;
  createdAt: IsoInstant;
  updatedAt: IsoInstant;
  deletedAt: IsoInstant | null;
  deletedReason: string | null;
}

export interface CopyRow {
  id: UUID;
  articleId: UUID;
  attachmentId: UUID | null;
  acquisitionChannel: M3AcquisitionChannel | null;
  licenceId: UUID | null;
  openAccessLicence: string | null;
  requestedAt: IsoInstant | null;
  receivedAt: IsoInstant | null;
  cost: string | null;
  currency: string | null;
  restrictions: string | null;
  sharedWithHcAt: IsoInstant | null;
  sharedWithHcRequestRef: string | null;
  translationAttachmentId: UUID | null;
}

export interface LicenceRow {
  id: UUID;
  provider: string;
  scope: string;
  allowsRegulatorySharing: boolean;
  maxRetentionYears: number | null;
  validFrom: IsoDate;
  validTo: IsoDate | null;
  contractDocumentId: UUID;
}

export interface LocalReviewRow {
  id: UUID;
  sourceId: UUID;
  issueLabel: string;
  reviewedAt: IsoInstant;
  reviewerId: UUID;
  articlesFound: number;
  searchRecordId: UUID;
  evidenceAttachmentId: UUID | null;
}

/** Lot M3-14 : synthèse de période. */
export interface PeriodSummaryRow {
  id: UUID;
  reportId: UUID | null;
  substanceId: UUID;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  asOf: IsoInstant;
  coverageOk: boolean;
  gaps: JsonValue;
  counts: JsonValue;
  documentId: UUID | null;
  documentVersionId: UUID | null;
  deadlineId: UUID | null;
  readyAt: IsoInstant | null;
  createdAt: IsoInstant;
}

/** Tables de M3 et leur type de ligne. */
export interface M3Tables {
  sources: SourceRow;
  strategies: StrategyRow;
  terms: TermRow;
  queries: QueryRow;
  runs: RunRow;
  articles: ArticleRow;
  hits: HitRow;
  screenings: ScreeningRow;
  outcomes: OutcomeRow;
  copies: CopyRow;
  licences: LicenceRow;
  localReviews: LocalReviewRow;
  periodSummaries: PeriodSummaryRow;
}

/** Nom d'une table de M3. */
export type M3Table = keyof M3Tables;

/** Correspondance table → modèle Prisma et nature des champs (conversion des dates). */
export const M3_TABLE_DEFS: Record<
  M3Table,
  { model: string; dates?: string[]; instants?: string[]; decimals?: string[]; bytes?: string[] }
> = {
  sources: { model: 'm3LitSource', instants: ['updatedAt'] },
  strategies: {
    model: 'm3LitStrategy',
    dates: ['effectiveFrom', 'effectiveTo'],
    instants: ['createdAt', 'updatedAt', 'deletedAt'],
  },
  terms: { model: 'm3LitStrategyTerm', instants: ['createdAt', 'deletedAt'] },
  queries: { model: 'm3LitStrategyQuery', instants: ['createdAt', 'deletedAt'] },
  runs: {
    model: 'm3LitRun',
    dates: ['windowFrom', 'windowTo'],
    instants: ['scheduledFor', 'startedAt', 'completedAt', 'createdAt'],
  },
  articles: {
    model: 'm3Article',
    instants: ['firstRetrievedAt', 'receivedByContractorAt', 'createdAt', 'updatedAt'],
    bytes: ['correspondingAuthorContact'],
  },
  hits: { model: 'm3ArticleHit', instants: ['createdAt'] },
  screenings: { model: 'm3Screening', instants: ['decidedAt', 'qcAt'] },
  outcomes: {
    model: 'm3ArticleOutcome',
    dates: ['day0'],
    instants: ['confirmedAt', 'createdAt', 'updatedAt', 'deletedAt', 'handedOffAt'],
  },
  copies: {
    model: 'm3ArticleCopy',
    instants: ['requestedAt', 'receivedAt', 'sharedWithHcAt'],
    decimals: ['cost'],
  },
  licences: { model: 'm3CopyrightLicence', dates: ['validFrom', 'validTo'] },
  localReviews: { model: 'm3LocalSourceReview', instants: ['reviewedAt'] },
  periodSummaries: {
    model: 'm3PeriodSummary',
    dates: ['periodStart', 'periodEnd'],
    instants: ['asOf', 'readyAt', 'createdAt'],
  },
};
