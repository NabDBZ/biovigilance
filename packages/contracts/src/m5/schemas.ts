/**
 * DTO de l'API REST de M5 (`/api/v1/m5/...`, `M5_veille_homologations.md` §7) : corps d'entrée,
 * chaînes de requête et vues, en schémas Zod stricts.
 *
 * **PII** (§5.2) : seuls les contacts des concédants (`M5DealContact.fullName`, `email`,
 * `phone`) sont PII — marqués `pii()`, chiffrés au repos et masqués par défaut en sortie. Les
 * conditions financières d'une offre ne sont renvoyées qu'avec `m5.deal.financials` (champ
 * `financials` absent sinon). Les tableaux de bord et indicateurs sont agrégés et sans PII, avec
 * un `asOf` reproductible.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '../common.js';
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { dinSchema, submissionAuthoritySchema } from '../enums.js';
import { esignProofSchema } from '../esign.js';
import { maskedValueSchema, pii } from '../pii.js';
import * as e from './enums.js';

const text = z.string().trim().min(1).max(10_000);
const label = z.string().trim().min(1).max(500);
const count = z.number().int().nonnegative();
/** Montant décimal en chaîne (CAD, pourcentage). */
const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/, 'décimal en chaîne attendu');
/** Code de référentiel en majuscules (frais, norme, jalon, diligence). */
export const m5RefCodeSchema = z
  .string()
  .regex(/^[A-Z0-9][A-Z0-9_.-]*$/)
  .max(64);
/** Code de source du catalogue (`S01` … `S19`). */
export const m5SourceCodeSchema = z.string().regex(/^S\d{2}$/);
/** Période `AAAA-MM`. */
export const m5PeriodSchema = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
const audit = { createdAt: isoInstantSchema, updatedAt: isoInstantSchema };

/** Paramètre `:id`. */
export const m5IdParamsSchema = z.object({ id: uuidSchema }).strict();
/** Paramètre `:code` d'une source. */
export const m5SourceParamsSchema = z.object({ code: m5SourceCodeSchema }).strict();
/** Paramètres d'un élément de diligence. */
export const m5DiligenceParamsSchema = z
  .object({ id: uuidSchema, itemCode: m5RefCodeSchema })
  .strict();
/** Paramètre `:kind` d'un référentiel (`fees` ou `standards`). */
export const m5ReferenceKindParamsSchema = z
  .object({ kind: z.enum(['fees', 'standards']) })
  .strict();
/** Paramètres `:kind` et `:id` d'une version de référentiel. */
export const m5ReferenceVersionParamsSchema = m5ReferenceKindParamsSchema
  .extend({ id: uuidSchema })
  .strict();
/** Paramètres d'une action sur un changement réglementaire. */
export const m5RegItemActionParamsSchema = z
  .object({ id: uuidSchema, action: z.enum(['screen', 'assess', 'plan', 'close']) })
  .strict();

// ───────────────────────────── Tableau de bord et produits ─────────────────────────────

/** Chaîne de requête de `GET /dashboard`. */
export const m5DashboardQuerySchema = z
  .object({
    scenario: e.m5ScenarioSchema.optional(),
    wave: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .optional(),
    asOf: isoInstantSchema.optional(),
  })
  .strict();

/** Tableau de bord (agrégé, sans PII ni condition financière ; `asOf` reproductible). */
export const m5DashboardSchema = z
  .object({
    asOf: isoInstantSchema,
    scenario: e.m5ScenarioSchema.nullable(),
    matrix: z.array(
      z
        .object({
          productId: uuidSchema,
          cells: z.array(
            z
              .object({
                subtype: e.m5AuthSubtypeSchema,
                authorizationId: uuidSchema.nullable(),
                status: e.m5AuthStatusSchema.nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
    nextMilestones: z.array(
      z
        .object({
          milestoneId: uuidSchema,
          planCode: m5RefCodeSchema,
          forecastEndDate: isoDateSchema.nullable(),
          status: e.m5MilestoneStatusSchema,
          critical: z.boolean(),
        })
        .strict(),
    ),
    kpis: z.array(z.object({ code: z.string(), value: z.number(), unit: z.string() }).strict()),
  })
  .strict();

// ───────────────────────────── Autorisations ─────────────────────────────

/** Vue d'une autorisation (`RegulatoryAuthorization` + `M5AuthorizationDetail`). */
export const m5AuthorizationSchema = z
  .object({
    id: uuidSchema,
    authorizationId: uuidSchema,
    subtype: e.m5AuthSubtypeSchema,
    status: e.m5AuthStatusSchema,
    scenario: e.m5ScenarioSchema,
    authority: submissionAuthoritySchema,
    dossierNumber: z.string().nullable(),
    installationLabel: z.string().nullable(),
    licensorPartnerId: uuidSchema.nullable(),
    substanceIds: z.array(uuidSchema),
    presentationIds: z.array(uuidSchema),
    serviceStandardCode: m5RefCodeSchema.nullable(),
    feeCode: m5RefCodeSchema.nullable(),
    feeExpectedCad: decimal.nullable(),
    feeSmeApplied: z.boolean(),
    feeCreditApplied: z.boolean(),
    feeInvoicedCad: decimal.nullable(),
    feePaidAt: isoInstantSchema.nullable(),
    plannedSubmissionAt: isoInstantSchema.nullable(),
    submittedAt: isoInstantSchema.nullable(),
    acknowledgedAt: isoInstantSchema.nullable(),
    clockStoppedDays: count,
    decisionAt: isoInstantSchema.nullable(),
    issuedAt: isoInstantSchema.nullable(),
    expiresAt: isoInstantSchema.nullable(),
    /** Échéance de la norme (`M5_HC_CLOCK_<code>`), informative. */
    standardDueAt: isoInstantSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    conditions: z.string().nullable(),
    notes: z.string().nullable(),
    ...audit,
  })
  .strict();

/** Chaîne de requête de `GET /authorizations`. */
export const m5AuthorizationListQuerySchema = pageRequestQuerySchema
  .extend({
    subtype: e.m5AuthSubtypeSchema.optional(),
    status: e.m5AuthStatusSchema.optional(),
    productId: uuidSchema.optional(),
    overdueStandard: z.enum(['true', 'false']).optional(),
  })
  .strict();

/** Corps de `POST /authorizations`. */
export const m5AuthorizationCreateBodySchema = z
  .object({
    subtype: e.m5AuthSubtypeSchema,
    presentationIds: z.array(uuidSchema).default([]),
    productIds: z.array(uuidSchema).default([]),
    scenario: e.m5ScenarioSchema,
    authority: submissionAuthoritySchema,
    plannedSubmissionAt: isoInstantSchema.optional(),
    licensorPartnerId: uuidSchema.optional(),
    substanceIds: z.array(uuidSchema).default([]),
    installationLabel: label.optional(),
    notes: text.optional(),
  })
  .strict();

/** Corps de `PATCH /authorizations/:id` (motif obligatoire). */
export const m5AuthorizationPatchBodySchema = z
  .object({
    plannedSubmissionAt: isoInstantSchema.optional(),
    dossierNumber: z.string().trim().min(1).max(64).optional(),
    installationLabel: label.optional(),
    substanceIds: z.array(uuidSchema).optional(),
    presentationIds: z.array(uuidSchema).optional(),
    feeInvoicedCad: decimal.optional(),
    feePaidAt: isoInstantSchema.optional(),
    conditions: text.optional(),
    notes: text.optional(),
    reason: reasonSchema,
  })
  .strict();

/** Corps de `POST /authorizations/:id/transitions` (§3.2). */
export const m5AuthorizationTransitionBodySchema = z
  .object({
    event: e.m5AuthEventSchema,
    at: isoInstantSchema.optional(),
    number: z.string().trim().min(1).max(64).optional(),
    /** Seconde saisie du numéro (double vérification, REQ-M5-028). */
    numberConfirmation: z.string().trim().min(1).max(64).optional(),
    dossierNumber: z.string().trim().min(1).max(64).optional(),
    expiresAt: isoInstantSchema.optional(),
    documentId: uuidSchema.optional(),
    reason: reasonSchema.optional(),
    /** Contournement motivé de l'avertissement RSD (REQ-M5-009). */
    overrideWarning: z.boolean().optional(),
  })
  .strict()
  .refine(
    (b) => b.event !== 'issue' || (b.number !== undefined && b.number === b.numberConfirmation),
    {
      message: 'numéro saisi deux fois à l’identique (REQ-M5-028)',
      path: ['numberConfirmation'],
    },
  )
  .refine((b) => !['issue', 'refuse'].includes(b.event) || b.documentId !== undefined, {
    message: 'lettre jointe obligatoire',
    path: ['documentId'],
  });

/** Corps de `POST /authorizations/:id/clock-events`. */
export const m5ClockEventBodySchema = z
  .object({
    kind: e.m5ClockEventKindSchema,
    at: isoInstantSchema,
    documentId: uuidSchema.optional(),
    note: text.optional(),
  })
  .strict();

/** Corps de `POST /authorizations/from-template` (§5.3). */
export const m5FromTemplateBodySchema = z
  .object({ productId: uuidSchema, scenario: e.m5ScenarioSchema })
  .strict();

/** Fiche d'enregistrement d'un produit (`GET /products/:id/registration`, consommé par M2). */
export const m5ProductRegistrationSchema = z
  .object({
    productId: uuidSchema,
    presentations: z.array(
      z
        .object({
          presentationId: uuidSchema,
          din: dinSchema.nullable(),
          strength: z.string().nullable(),
        })
        .strict(),
    ),
    authorizations: z.array(m5AuthorizationSchema),
    milestones: z.array(
      z
        .object({
          milestoneId: uuidSchema,
          planCode: m5RefCodeSchema,
          status: e.m5MilestoneStatusSchema,
        })
        .strict(),
    ),
    licensorPartnerId: uuidSchema.nullable(),
    /** Monographie ou étiquette en vigueur. */
    currentLabellingDocumentVersionId: uuidSchema.nullable(),
  })
  .strict();

// ───────────────────────────── Plans de référence et jalons ─────────────────────────────

/** Chaîne de requête de `GET /baselines`. */
export const m5BaselineListQuerySchema = z
  .object({ scenario: e.m5ScenarioSchema.optional() })
  .strict();

/** Vue `M5Baseline`. */
export const m5BaselineSchema = z
  .object({
    id: uuidSchema,
    scenario: e.m5ScenarioSchema,
    name: z.string(),
    version: z.number().int().positive(),
    status: e.m5BaselineStatusSchema,
    day0: isoDateSchema,
    importedFrom: z.string().nullable(),
    importedSha256: sha256HexSchema.nullable(),
    frozenAt: isoInstantSchema.nullable(),
    signatureDocVersionId: uuidSchema.nullable(),
  })
  .strict();

/** Vue `M5Milestone` (référence, prévision, réel, écart). */
export const m5MilestoneSchema = z
  .object({
    id: uuidSchema,
    baselineId: uuidSchema,
    planCode: m5RefCodeSchema,
    kind: e.m5MilestoneKindSchema,
    name: z.string(),
    phase: z.string().nullable(),
    wave: z.string().nullable(),
    productIds: z.array(uuidSchema),
    authorizationDetailId: uuidSchema.nullable(),
    critical: z.boolean(),
    baseStartDate: isoDateSchema.nullable(),
    baseEndDate: isoDateSchema,
    forecastEndDate: isoDateSchema.nullable(),
    actualStartDate: isoDateSchema.nullable(),
    actualEndDate: isoDateSchema.nullable(),
    varianceDays: z.number().int(),
    status: e.m5MilestoneStatusSchema,
    dependsOn: z.array(
      z.object({ milestoneId: uuidSchema, lagDays: z.number().int(), soft: z.boolean() }).strict(),
    ),
    sourceRef: z.string(),
  })
  .strict();

/** Corps de `POST /baselines/:id/freeze` (signature `approved`). */
export const m5BaselineFreezeBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Corps de `POST /baselines/:id/rebaseline`. */
export const m5RebaselineBodySchema = z.object({ reason: reasonSchema }).strict();

/** Corps de `PATCH /milestones/:id` (successeurs recalculés). */
export const m5MilestonePatchBodySchema = z
  .object({
    forecastEndDate: isoDateSchema.optional(),
    forecastNote: text.optional(),
    actualStartDate: isoDateSchema.optional(),
    actualEndDate: isoDateSchema.optional(),
    status: e.m5MilestoneStatusSchema.optional(),
    evidenceDocumentId: uuidSchema.optional(),
    reason: reasonSchema,
  })
  .strict();

/** Réponse de `PATCH /milestones/:id` : jalon et successeurs recalculés. */
export const m5MilestonePatchResultSchema = z
  .object({ milestone: m5MilestoneSchema, successors: z.array(m5MilestoneSchema) })
  .strict();

/** Chaîne de requête de `GET /milestones/critical-path`. */
export const m5CriticalPathQuerySchema = z
  .object({
    scenario: e.m5ScenarioSchema,
    wave: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .optional(),
  })
  .strict();

/** Chemin critique et marge. */
export const m5CriticalPathSchema = z
  .object({
    scenario: e.m5ScenarioSchema,
    milestoneIds: z.array(uuidSchema),
    endDate: isoDateSchema,
    slackDays: z.number().int(),
  })
  .strict();

// ───────────────────────────── Concédants ─────────────────────────────

/** Contact d'un concédant en entrée (PII). */
export const m5DealContactInputSchema = z
  .object({
    fullName: pii(z.string().trim().min(1).max(200), 'contact du concédant'),
    email: pii(z.string().trim().email().max(320), 'contact du concédant').optional(),
    phone: pii(z.string().trim().min(3).max(40), 'contact du concédant').optional(),
    roleTitle: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

const piiOut = (max: number) =>
  pii(z.union([z.string().max(max), maskedValueSchema]), 'contact du concédant');

/** Contact d'un concédant en sortie (masqué par défaut). */
export const m5DealContactSchema = z
  .object({
    id: uuidSchema,
    fullName: piiOut(200),
    email: piiOut(320).nullable(),
    phone: piiOut(40).nullable(),
    roleTitle: z.string().nullable(),
  })
  .strict();

/** Conditions financières d'une offre (permission `m5.deal.financials` seulement). */
export const m5DealFinancialsSchema = z
  .object({
    offerSupplyPricePct: decimal.nullable(),
    offerRoyaltyPct: decimal.nullable(),
    offerUpfrontCad: decimal.nullable(),
    offerMilestonesCad: decimal.nullable(),
    offerTermYears: z.number().int().positive().nullable(),
    offerExclusivityQc: z.boolean().nullable(),
    offerMinQty: z.string().nullable(),
    offerErosionClause: z.string().nullable(),
  })
  .strict();

/** Vue `M5LicensorDeal` (financier filtré selon la permission). */
export const m5LicensorDealSchema = z
  .object({
    id: uuidSchema,
    partnerId: uuidSchema.nullable(),
    candidateName: z.string(),
    productId: uuidSchema,
    profile: e.m5DealProfileSchema,
    stage: e.m5DealStageSchema,
    priority: z.number().int(),
    licensorDrugCodes: z.array(z.number().int().positive()),
    licensorDins: z.array(dinSchema),
    manufacturesInCanada: z.boolean().nullable(),
    mraCountry: z.boolean().nullable(),
    ndaSignedAt: isoInstantSchema.nullable(),
    loiSignedAt: isoInstantSchema.nullable(),
    agreementSignedAt: isoInstantSchema.nullable(),
    agreementDocumentId: uuidSchema.nullable(),
    loaReceivedAt: isoInstantSchema.nullable(),
    loaDocumentId: uuidSchema.nullable(),
    nextStep: z.string().nullable(),
    nextStepDueAt: isoInstantSchema.nullable(),
    ownerUserId: uuidSchema.nullable(),
    abandonReason: z.string().nullable(),
    contacts: z.array(m5DealContactSchema),
    diligence: z.array(
      z
        .object({
          itemCode: m5RefCodeSchema,
          status: e.m5DiligenceStatusSchema,
          dueAt: isoInstantSchema.nullable(),
          evidenceDocumentId: uuidSchema.nullable(),
        })
        .strict(),
    ),
    financials: m5DealFinancialsSchema.optional(),
    ...audit,
  })
  .strict();

/** Corps de `POST /licensor-deals`. */
export const m5LicensorDealCreateBodySchema = z
  .object({
    candidateName: label,
    productId: uuidSchema,
    profile: e.m5DealProfileSchema.default('unknown'),
    priority: z.number().int().min(0).max(100).default(0),
    licensorDrugCodes: z.array(z.number().int().positive()).default([]),
    licensorDins: z.array(dinSchema).default([]),
    contacts: z.array(m5DealContactInputSchema).default([]),
  })
  .strict();

/** Corps de `PATCH /licensor-deals/:id` (étape : `agreement_signed` et `loa_received` exigent le document). */
export const m5LicensorDealPatchBodySchema = z
  .object({
    stage: e.m5DealStageSchema.optional(),
    stageDocumentId: uuidSchema.optional(),
    abandonReason: text.optional(),
    nextStep: text.optional(),
    nextStepDueAt: isoInstantSchema.optional(),
    contacts: z.array(m5DealContactInputSchema).optional(),
    financials: partialNoDefaults(m5DealFinancialsSchema).strict().optional(),
    reason: reasonSchema.optional(),
  })
  .strict()
  .refine(
    (b) =>
      !(b.stage === 'agreement_signed' || b.stage === 'loa_received') ||
      b.stageDocumentId !== undefined,
    { message: 'document signé (entente ou LoA) obligatoire', path: ['stageDocumentId'] },
  )
  .refine((b) => b.stage !== 'abandoned' || b.abandonReason !== undefined, {
    message: 'motif d’abandon obligatoire',
    path: ['abandonReason'],
  });

/** Corps de `POST /licensor-deals/:id/diligence/:itemCode`. */
export const m5DiligenceBodySchema = z
  .object({ status: e.m5DiligenceStatusSchema, evidenceDocumentId: uuidSchema.optional() })
  .strict();

/** Chaîne de requête de `GET /licensor-deals/compare`. */
export const m5DealCompareQuerySchema = z.object({ productId: uuidSchema }).strict();

/** Offres comparées (accès financier seulement). */
export const m5DealComparisonSchema = z
  .object({
    productId: uuidSchema,
    offers: z.array(
      z
        .object({
          dealId: uuidSchema,
          effectiveCostPct: decimal.nullable(),
          financials: m5DealFinancialsSchema,
          thresholdAlerts: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)),
        })
        .strict(),
    ),
  })
  .strict();

// ───────────────────────────── Référentiels (frais, normes) ─────────────────────────────

/** Vue d'une version de référentiel (frais ou norme). */
export const m5ReferenceVersionSchema = z
  .object({
    id: uuidSchema,
    kind: e.m5ReferenceKindSchema,
    code: m5RefCodeSchema,
    version: z.number().int().positive(),
    labelFr: z.string(),
    labelEn: z.string(),
    /** Frais : montant ; norme : `totalDays`. */
    amountCad: decimal.nullable(),
    totalDays: z.number().int().positive().nullable(),
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.nullable(),
    sourceUrl: z.string().url(),
    verification: e.m5VerificationSchema,
    searchRecordId: uuidSchema.nullable(),
    proposedById: uuidSchema,
    verifiedById: uuidSchema.nullable(),
    verifiedAt: isoInstantSchema.nullable(),
    status: z.enum(['proposed', 'active', 'superseded', 'rejected']),
  })
  .strict();

/** Corps de `POST /reference/{fees|standards}` (nouvelle version proposée). */
export const m5ReferenceProposeBodySchema = z
  .object({
    code: m5RefCodeSchema,
    labelFr: label,
    labelEn: label,
    amountCad: decimal.optional(),
    unit: z
      .enum([
        'per_submission',
        'per_din_year',
        'per_installation',
        'per_building_year',
        'per_certificate',
      ])
      .optional(),
    smeReductionPct: z.number().int().min(0).max(100).optional(),
    creditIfStdMissed: z.number().int().min(0).max(100).optional(),
    segments: z
      .array(
        z.object({ name: z.string().min(1).max(50), days: z.number().int().positive() }).strict(),
      )
      .optional(),
    totalDays: z.number().int().positive().optional(),
    startEvent: z.enum(['acknowledged', 'complete_application', 'submitted']).optional(),
    clockStopAllowed: z.boolean().optional(),
    authority: submissionAuthoritySchema.optional(),
    effectiveFrom: isoDateSchema,
    sourceUrl: z.string().url(),
    searchRecordId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /reference/{fees|standards}/:id/verify` (2e personne ≠ auteur). */
export const m5ReferenceVerifyBodySchema = z
  .object({ decision: z.enum(['confirmed', 'rejected']), reason: reasonSchema.optional() })
  .strict();

// ───────────────────────────── Veille ─────────────────────────────

/** Chaîne de requête de `GET /watch/products`. */
export const m5WatchProductsQuerySchema = pageRequestQuerySchema
  .extend({
    ingredient: z.string().trim().min(1).max(200).optional(),
    company: z.string().trim().min(1).max(200).optional(),
    status: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

/** Produit observé dans la BDPP (données publiques). */
export const m5ExternalProductSchema = z
  .object({
    drugCode: z.number().int().positive(),
    din: z.string().nullable(),
    brandName: z.string(),
    companyName: z.string(),
    status: z.string(),
    statusDate: isoDateSchema.nullable(),
    schedules: z.array(z.string()),
    ingredients: z.array(
      z
        .object({ name: z.string(), strength: z.string().optional(), unit: z.string().optional() })
        .strict(),
    ),
    lastSeenAt: isoInstantSchema,
  })
  .strict();

/** Entrée de la liste de veille. */
export const m5WatchlistEntryBodySchema = z
  .object({
    kind: e.m5WatchKindSchema,
    value: z.string().trim().min(1).max(200),
    label,
    productId: uuidSchema.optional(),
    substanceId: uuidSchema.optional(),
    role: e.m5WatchRoleSchema,
    sourceCodes: z.array(m5SourceCodeSchema).default([]),
    active: z.boolean().default(true),
  })
  .strict();

/** Vue d'une entrée de veille. */
export const m5WatchlistEntrySchema = z
  .object({
    id: uuidSchema,
    kind: e.m5WatchKindSchema,
    value: z.string(),
    label: z.string(),
    productId: uuidSchema.nullable(),
    substanceId: uuidSchema.nullable(),
    role: e.m5WatchRoleSchema,
    sourceCodes: z.array(m5SourceCodeSchema),
    active: z.boolean(),
  })
  .strict();

/** Corps de `PATCH /watchlist/:id`. */
export const m5WatchlistPatchBodySchema = z
  .object({
    label: label.optional(),
    role: e.m5WatchRoleSchema.optional(),
    sourceCodes: z.array(m5SourceCodeSchema).optional(),
    active: z.boolean().optional(),
  })
  .strict();

/** Chaîne de requête de `GET /alerts`. */
export const m5AlertListQuerySchema = pageRequestQuerySchema
  .extend({
    status: e.m5AlertStatusSchema.optional(),
    severity: e.m5SeveritySchema.optional(),
    type: e.m5AlertTypeSchema.optional(),
  })
  .strict();

/** Vue `M5Alert`. */
export const m5AlertSchema = z
  .object({
    id: uuidSchema,
    type: e.m5AlertTypeSchema,
    severity: e.m5SeveritySchema,
    status: e.m5AlertStatusSchema,
    title: z.string(),
    summary: z.string(),
    entityType: z.string(),
    entityId: z.string(),
    watchlistEntryId: uuidSchema.nullable(),
    productId: uuidSchema.nullable(),
    dealId: uuidSchema.nullable(),
    runId: uuidSchema.nullable(),
    triagedById: uuidSchema.nullable(),
    triagedAt: isoInstantSchema.nullable(),
    decisionReason: z.string().nullable(),
    taskId: uuidSchema.nullable(),
    /** Échéance de tri (`M5_ALERT_TRIAGE`). */
    triageDueAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

/** Corps de `POST /alerts/:id/triage` (motif si `dismissed`). */
export const m5AlertTriageBodySchema = z
  .object({
    decision: e.m5AlertDecisionSchema,
    reason: reasonSchema.optional(),
    createTask: z.boolean().default(false),
  })
  .strict()
  .refine((b) => b.decision !== 'dismissed' || b.reason !== undefined, {
    message: 'motif obligatoire pour écarter une alerte',
    path: ['reason'],
  });

// ───────────────────────────── Veille réglementaire ─────────────────────────────

/** Chaîne de requête de `GET /regulatory-items`. */
export const m5RegItemListQuerySchema = pageRequestQuerySchema
  .extend({
    impact: e.m5ImpactLevelSchema.optional(),
    status: e.m5RegItemStatusSchema.optional(),
    jurisdiction: e.m5JurisdictionSchema.optional(),
    source: m5SourceCodeSchema.optional(),
  })
  .strict();

const moduleRef = z.enum(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);

/** Vue `M5RegulatoryItem`. */
export const m5RegulatoryItemSchema = z
  .object({
    id: uuidSchema,
    sourceId: uuidSchema,
    externalId: z.string(),
    title: z.string(),
    url: z.string(),
    jurisdiction: e.m5JurisdictionSchema,
    docKind: e.m5DocKindSchema,
    publishedAt: isoInstantSchema.nullable(),
    effectiveDate: isoDateSchema.nullable(),
    commentDeadline: isoDateSchema.nullable(),
    detectedAt: isoInstantSchema,
    matchedKeywords: z.array(z.string()),
    scope: z.number().int().min(0).max(3).nullable(),
    nature: z.number().int().min(0).max(3).nullable(),
    urgency: z.number().int().min(0).max(1).nullable(),
    score: z.number().int().min(0).nullable(),
    impact: e.m5ImpactLevelSchema,
    impactRationale: z.string().nullable(),
    affectedAreas: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)),
    affectedModules: z.array(moduleRef),
    affectedAuthorizationIds: z.array(uuidSchema),
    status: e.m5RegItemStatusSchema,
    assessedById: uuidSchema.nullable(),
    assessedAt: isoInstantSchema.nullable(),
    reviewDocVersionId: uuidSchema.nullable(),
  })
  .strict();

/** Corps des actions `screen`, `assess`, `plan`, `close` (score corrigé avec motif, §3.5). */
export const m5RegItemActionBodySchema = z
  .object({
    scope: z.number().int().min(0).max(3).optional(),
    nature: z.number().int().min(0).max(3).optional(),
    urgency: z.number().int().min(0).max(1).optional(),
    impactRationale: text.optional(),
    affectedAreas: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).optional(),
    affectedModules: z.array(moduleRef).optional(),
    affectedAuthorizationIds: z.array(uuidSchema).optional(),
    tasks: z
      .array(
        z
          .object({
            kind: z.enum([
              'assess_impact',
              'update_reference',
              'update_template',
              'revise_sop',
              'inform_module',
              'prepare_comments',
            ]),
            assigneeRole: z
              .string()
              .regex(/^[a-z][a-z0-9_]*$/)
              .optional(),
          })
          .strict(),
      )
      .optional(),
    /** Évaluation d'un impact `critical` : signature `reviewed` de `qa`. */
    esign: esignProofSchema.optional(),
    reason: reasonSchema.optional(),
  })
  .strict();

// ───────────────────────────── Sources et ingestions ─────────────────────────────

/** Vue `M5Source` (santé du connecteur). */
export const m5SourceSchema = z
  .object({
    id: uuidSchema,
    code: m5SourceCodeSchema,
    connectorKey: z.string(),
    name: z.string(),
    baseUrl: z.string(),
    format: z.string(),
    publisherFrequency: z.string(),
    pollCron: z.string(),
    licence: z.string(),
    attribution: z.string().nullable(),
    enabled: z.boolean(),
    lastSuccessAt: isoInstantSchema.nullable(),
    lastFailureAt: isoInstantSchema.nullable(),
    consecutiveFailures: count,
    verification: e.m5VerificationSchema,
  })
  .strict();

/** Vue `M5IngestionRun`. */
export const m5IngestionRunSchema = z
  .object({
    id: uuidSchema,
    sourceId: uuidSchema,
    startedAt: isoInstantSchema,
    finishedAt: isoInstantSchema.nullable(),
    status: e.m5RunStatusSchema,
    trigger: e.m5RunTriggerSchema,
    itemsFetched: count,
    itemsNew: count,
    itemsChanged: count,
    rawSha256: z.array(sha256HexSchema),
    /** Code d'erreur technique (jamais de PII). */
    error: z.string().max(500).nullable(),
    searchRecordId: uuidSchema,
  })
  .strict();

/** Corps de `POST /sources/:code/run`. */
export const m5SourceRunBodySchema = z.object({ trigger: z.literal('manual') }).strict();

/** Réponse d'un lancement d'ingestion. */
export const m5RunStartedSchema = z.object({ runId: uuidSchema }).strict();

/** Corps de `POST /sources/:code/upload` (mode dégradé ; fichier téléversé par M0). */
export const m5SourceUploadBodySchema = z
  .object({
    fileId: uuidSchema,
    retrievedAt: isoInstantSchema,
    sourceUrl: z.string().url().optional(),
    note: text.optional(),
  })
  .strict();

/** Corps de `PATCH /sources/:code` (changement de configuration via M0, REQ-M0-005). */
export const m5SourcePatchBodySchema = z
  .object({
    enabled: z.boolean().optional(),
    pollCron: z
      .string()
      .regex(/^(\S+\s+){4}\S+$/, 'expression cron à 5 champs')
      .optional(),
    config: z
      .record(
        z.string().regex(/^[a-z][a-zA-Z0-9_]*$/),
        z.union([z.string(), z.number(), z.boolean()]),
      )
      .optional(),
  })
  .strict();

// ───────────────────────────── Registre des recherches ─────────────────────────────

/** Chaîne de requête de `GET /searches`. */
export const m5SearchListQuerySchema = pageRequestQuerySchema
  .extend({
    sourceDetail: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    q: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

/** Résultat d'une recherche. */
export const m5SearchResultItemSchema = z
  .object({
    rank: z.number().int().positive(),
    externalRef: z.string().min(1).max(200),
    title: z.string().max(1000),
    facts: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/), z.string().max(500)),
    verdict: z.enum(['confirmed', 'to_correct', 'unverifiable']).optional(),
  })
  .strict();

/** Corps de `POST /searches` (recherche manuelle avec preuves). */
export const m5SearchCreateBodySchema = z
  .object({
    sourceDetail: z.string().regex(/^[a-z][a-z0-9_]*$/),
    queryText: z.string().trim().min(1).max(5000),
    endpointUrl: z.string().url().optional(),
    resultSummary: text,
    conclusion: text.optional(),
    items: z.array(m5SearchResultItemSchema).default([]),
    attachmentFileIds: z.array(uuidSchema).default([]),
  })
  .strict();

/** Vue d'une recherche (`SearchRecord` + détail M5). */
export const m5SearchSchema = z
  .object({
    searchRecordId: uuidSchema,
    sourceDetail: z.string(),
    queryText: z.string(),
    endpointUrl: z.string().nullable(),
    performedBy: z.string().regex(/^(?:user|legacy_import|connector:[a-z][a-z0-9_]*)$/),
    performedAt: isoInstantSchema,
    responseSha256: sha256HexSchema.nullable(),
    resultSummary: z.string(),
    conclusion: z.string().nullable(),
    legacy: z.boolean(),
    verification: e.m5VerificationSchema,
    items: z.array(m5SearchResultItemSchema),
  })
  .strict();

/** Corps de `POST /searches/:id/link`. */
export const m5SearchLinkBodySchema = z
  .object({ entityType: z.string().regex(/^[a-z][a-z0-9_]*$/), entityId: uuidSchema })
  .strict();

// ───────────────────────────── Questions aux autorités ─────────────────────────────

/** Corps de `POST /authority-questions`. */
export const m5AuthorityQuestionBodySchema = z
  .object({
    code: z
      .string()
      .regex(/^[A-Z0-9][A-Z0-9-]*$/)
      .max(32),
    authority: submissionAuthoritySchema,
    question: text,
    blockingMilestoneIds: z.array(uuidSchema).default([]),
  })
  .strict();

/** Corps de `PATCH /authority-questions/:id` (réponse écrite jointe pour `answered`). */
export const m5AuthorityQuestionPatchBodySchema = z
  .object({
    status: e.m5QuestionStatusSchema.optional(),
    sentAt: isoInstantSchema.optional(),
    answeredAt: isoInstantSchema.optional(),
    answerSummary: text.optional(),
    answerDocumentId: uuidSchema.optional(),
  })
  .strict()
  .refine((b) => b.status !== 'answered' || b.answerDocumentId !== undefined, {
    message: 'réponse écrite jointe obligatoire',
    path: ['answerDocumentId'],
  });

/** Vue `M5AuthorityQuestion` (contact générique de l'autorité, pas de PII). */
export const m5AuthorityQuestionSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    authority: submissionAuthoritySchema,
    contact: z.string().nullable(),
    question: z.string(),
    status: e.m5QuestionStatusSchema,
    sentAt: isoInstantSchema.nullable(),
    answeredAt: isoInstantSchema.nullable(),
    answerSummary: z.string().nullable(),
    answerDocumentId: uuidSchema.nullable(),
    blockingMilestoneIds: z.array(uuidSchema),
  })
  .strict();

// ───────────────────────────── Import antérieur, VAN, indicateurs, rapport ─────────────────────────────

/** Corps de `POST /imports/legacy`. */
export const m5LegacyImportBodySchema = z
  .object({
    files: z
      .array(
        z
          .string()
          .regex(/^[A-Za-z0-9_./-]+$/)
          .max(512),
      )
      .min(1),
    mappingVersion: z.string().regex(/^\d+\.\d+(?:\.\d+)?$/),
    dryRun: z.boolean().default(true),
  })
  .strict();

/** Rapport d'import (comptes et anomalies). */
export const m5LegacyImportReportSchema = z
  .object({
    importId: uuidSchema.nullable(),
    dryRun: z.boolean(),
    counts: z.array(z.object({ entity: z.string(), count }).strict()),
    anomalies: z.array(
      z.object({ file: z.string(), section: z.string().optional(), code: z.string() }).strict(),
    ),
  })
  .strict();

/** Corps de `POST /npv/recalculate`. */
export const m5NpvRecalculateBodySchema = z
  .object({
    reason: reasonSchema,
    overrides: z
      .array(
        z
          .object({
            productId: uuidSchema,
            launchMonth: z.number().int().min(1).max(120).optional(),
            revMaturity: z.number().nonnegative().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

/** Vue `M5NpvRun` (accès financier). */
export const m5NpvRunSchema = z
  .object({
    id: uuidSchema,
    modelVersion: z.string(),
    isReference: z.boolean(),
    triggerMilestoneId: uuidSchema.nullable(),
    baseNpv: z.number(),
    deltaVsReference: z.number(),
    scenarios: z.array(
      z
        .object({
          name: z.enum(['prudent', 'base', 'kit', 'favorable']),
          npv: z.number(),
          trough: z.number(),
          paybackYear: z.number().int().nullable(),
          ebitda2033: z.number(),
        })
        .strict(),
    ),
    createdBy: z.enum(['user', 'system']),
    createdAt: isoInstantSchema,
  })
  .strict();

/** Chaîne de requête de `GET /kpis` (`asOf` reproductible). */
export const m5KpiQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, asOf: isoInstantSchema.optional() })
  .strict();

/** Séries d'indicateurs (agrégées, sans PII ; séries financières réservées à `m5.deal.financials`). */
export const m5KpiResponseSchema = z
  .object({
    asOf: isoInstantSchema,
    series: z.array(
      z
        .object({
          kpiCode: z.string().regex(/^[a-z][a-z0-9_]*$/),
          unit: z.string(),
          financial: z.boolean(),
          points: z.array(z.object({ at: isoDateSchema, value: z.number() }).strict()),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /reports/monthly`. */
export const m5MonthlyReportCreateBodySchema = z.object({ period: m5PeriodSchema }).strict();

/** Corps de `POST /reports/monthly/:id/{submit|sign|distribute}`. */
export const m5MonthlyReportActionBodySchema = z
  .object({ esign: esignProofSchema.optional(), reason: reasonSchema.optional() })
  .strict();

/** Vue `M5MonthlyReport`. */
export const m5MonthlyReportSchema = z
  .object({
    id: uuidSchema,
    period: m5PeriodSchema,
    status: e.m5ReportStatusSchema,
    documentId: uuidSchema,
    npvRunId: uuidSchema,
    snapshotAt: isoInstantSchema,
  })
  .strict();

/** Chaîne de requête des exports CSV (`registration.csv`, `watch.csv`). */
export const m5ExportQuerySchema = z
  .object({
    scenario: e.m5ScenarioSchema.optional(),
    subtype: e.m5AuthSubtypeSchema.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict();
