/**
 * DTO de l'API REST de M3 (`/api/v1/m3/...`, `M3_veille_bibliographique.md` §7) : corps d'entrée,
 * chaînes de requête et vues, en schémas Zod stricts.
 *
 * **PII** (M3 §5) : seules les coordonnées de l'auteur correspondant
 * (`correspondingAuthorContact`, déclarant potentiel) sont PII : marquées `pii()`, chiffrées au
 * repos, masquées par défaut en sortie ({@link maskedValueSchema}). Les auteurs d'un article sont
 * des métadonnées bibliographiques publiques. Aucune donnée de patient n'est stockée, sauf un
 * descripteur minimal (`patientDescriptor` : âge, sexe ; jamais d'initiales ni de date de
 * naissance). L'API `GET /period-summary` (compte de service M2) ne contient aucune PII et
 * accepte un `asOf` reproductible.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  uuidSchema,
} from '../common.js';
import { esignProofSchema } from '../esign.js';
import { maskedValueSchema, pii } from '../pii.js';
import { meddraCodeSchema, meddraVersionSchema } from '../m1/pii.js';
import * as e from './enums.js';

const title = z.string().trim().min(1).max(1000);
const text = z.string().trim().min(1).max(10_000);
const count = z.number().int().nonnegative();
const audit = { createdAt: isoInstantSchema, updatedAt: isoInstantSchema };

/** PMID (chiffres). */
export const pmidSchema = z.string().regex(/^\d{1,9}$/, 'PMID attendu');
/** DOI (préfixe `10.`, normalisé côté serveur). */
export const doiSchema = z
  .string()
  .trim()
  .regex(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?10\.\S+$/i, 'DOI attendu');
/** Identifiant Embase (PUI). */
export const embasePuiSchema = z.string().regex(/^L?\d{6,12}$/, 'PUI Embase attendu');
/** Descripteur minimal du patient (« homme, 54 ans ») : jamais d'initiales ni de date de naissance. */
export const patientDescriptorSchema = z.string().trim().min(1).max(64);
/** Coordonnées de l'auteur correspondant en entrée (PII). */
export const authorContactInputSchema = pii(
  z.string().trim().min(1).max(500),
  'auteur correspondant',
);
/** Coordonnées de l'auteur correspondant en sortie : en clair (démasquage audité) ou masquées. */
export const authorContactOutputSchema = pii(
  z.union([z.string().max(500), maskedValueSchema]),
  'auteur correspondant',
);

/** Paramètre `:id`. */
export const m3IdParamsSchema = z.object({ id: uuidSchema }).strict();
/** Paramètres `:id` et `:otherId` (différences entre versions). */
export const m3DiffParamsSchema = z.object({ id: uuidSchema, otherId: uuidSchema }).strict();
/** Réponse `202` d'un travail asynchrone. */
export const m3JobAcceptedSchema = z.object({ jobId: uuidSchema }).strict();

// ───────────────────────────── Sources ─────────────────────────────

/** Corps de `PUT /sources/:id`. */
export const m3SourceBodySchema = z
  .object({
    accessMode: e.m3AccessModeSchema,
    importFormats: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).max(10),
    reviewEveryDays: z.number().int().min(1).max(365).optional(),
    licenceId: uuidSchema.optional(),
    active: z.boolean(),
  })
  .strict();

/** Vue `LitSource`. */
export const m3SourceSchema = z
  .object({
    id: uuidSchema,
    code: e.m3SourceCodeSchema,
    name: z.string(),
    accessMode: e.m3AccessModeSchema,
    issn: z.string().nullable(),
    importFormats: z.array(z.string()),
    reviewEveryDays: z.number().int().positive().nullable(),
    licenceId: uuidSchema.nullable(),
    indexedInPubmed: z.boolean().nullable(),
    active: z.boolean(),
    updatedAt: isoInstantSchema,
  })
  .strict();

// ───────────────────────────── Stratégies ─────────────────────────────

/** Chaîne de requête de `GET /strategies`. */
export const m3StrategyListQuerySchema = pageRequestQuerySchema
  .extend({ substanceId: uuidSchema.optional(), status: e.m3StrategyStatusSchema.optional() })
  .strict();

/** Corps de `POST /strategies` (brouillon, éventuellement copié d'une version). */
export const m3StrategyCreateBodySchema = z
  .object({ substanceId: uuidSchema, basedOnVersionId: uuidSchema.optional() })
  .strict();

/** Corps de `PATCH /strategies/:id` (fréquence > 14 j : justification obligatoire). */
export const m3StrategyPatchBodySchema = z
  .object({
    frequencyDays: z.number().int().min(1).max(31).optional(),
    riskJustification: text.optional(),
    relevanceCriteria: text.optional(),
    includeClass: z.boolean().optional(),
    effectiveFrom: isoDateSchema.optional(),
  })
  .strict()
  .refine((b) => b.frequencyDays === undefined || b.frequencyDays <= 14 || !!b.riskJustification, {
    message: 'justification obligatoire au-delà de 14 jours',
    path: ['riskJustification'],
  });

/** Terme d'une stratégie. */
export const m3TermSchema = z
  .object({
    category: e.m3TermCategorySchema,
    value: z.string().trim().min(1).max(500),
    language: z.enum(['fr', 'en']).optional(),
  })
  .strict();

/** Requête d'une stratégie pour une source. */
export const m3QueryBodySchema = z
  .object({
    sourceId: uuidSchema,
    queryText: z.string().trim().min(1).max(20_000),
    limits: z
      .object({
        humansOnly: z.boolean().optional(),
        languages: z
          .array(z.string().regex(/^[a-z]{2,3}$/))
          .nullable()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

/** Vue d'une requête (texte exact exécuté et son empreinte). */
export const m3QuerySchema = m3QueryBodySchema
  .extend({ id: uuidSchema, strategyId: uuidSchema, queryHash: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();

/** Vue `LitStrategy`. */
export const m3StrategySchema = z
  .object({
    id: uuidSchema,
    substanceId: uuidSchema,
    version: z.number().int().positive(),
    status: e.m3StrategyStatusSchema,
    frequencyDays: z.number().int().positive(),
    riskJustification: z.string().nullable(),
    relevanceCriteria: z.string(),
    includeClass: z.boolean(),
    effectiveFrom: isoDateSchema.nullable(),
    effectiveTo: isoDateSchema.nullable(),
    documentId: uuidSchema.nullable(),
    approvedVersionId: uuidSchema.nullable(),
    authorId: uuidSchema,
    approverId: uuidSchema.nullable(),
    terms: z.array(m3TermSchema.extend({ id: uuidSchema }).strict()),
    queries: z.array(m3QuerySchema),
    ...audit,
  })
  .strict();

/** Corps de `POST /strategies/:id/preview-count` (PubMed seulement). */
export const m3PreviewCountBodySchema = z
  .object({ sourceId: uuidSchema, windowFrom: isoDateSchema, windowTo: isoDateSchema })
  .strict();

/** Réponse de `POST /strategies/:id/preview-count`. */
export const m3PreviewCountSchema = z.object({ count }).strict();

/** Différences entre deux versions de stratégie. */
export const m3StrategyDiffSchema = z
  .object({
    fromId: uuidSchema,
    toId: uuidSchema,
    changes: z.array(
      z
        .object({
          path: z.string().min(1),
          kind: z.enum(['added', 'removed', 'changed']),
          before: z.string().nullable(),
          after: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /strategies/:id/approve` (pv_head, e-sign `approved`, signataire ≠ auteur). */
export const m3StrategyApproveBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Corps de `POST /strategies/:id/review-no-change` (revue « sans changement » signée). */
export const m3StrategyReviewNoChangeBodySchema = z
  .object({ rationale: text, esign: esignProofSchema })
  .strict();

// ───────────────────────────── Exécutions et couverture ─────────────────────────────

/** Chaîne de requête de `GET /runs`. */
export const m3RunListQuerySchema = pageRequestQuerySchema
  .extend({
    strategyId: uuidSchema.optional(),
    status: e.m3RunStatusSchema.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict();

/** Corps de `POST /runs` (exécution immédiate de la fenêtre due). */
export const m3RunCreateBodySchema = z
  .object({ strategyId: uuidSchema, sourceId: uuidSchema })
  .strict();

/** Corps de `POST /runs/:id/import` (fichier et preuve téléversés par `POST /api/v1/m0/files`). */
export const m3RunImportBodySchema = z
  .object({
    fileId: uuidSchema,
    format: z.enum(['pubmed_xml', 'ris', 'csv', 'embase_xml']),
    reportedCount: count,
    executedAt: isoInstantSchema,
    evidenceFileId: uuidSchema,
    /** Écart entre le nombre affiché et le nombre importé. */
    countMismatchJustification: text.optional(),
  })
  .strict();

/** Vue `LitRun`. */
export const m3RunSchema = z
  .object({
    id: uuidSchema,
    strategyId: uuidSchema,
    queryId: uuidSchema,
    sourceId: uuidSchema,
    windowFrom: isoDateSchema,
    windowTo: isoDateSchema,
    dateField: e.m3RunDateFieldSchema,
    scheduledFor: isoInstantSchema,
    startedAt: isoInstantSchema.nullable(),
    completedAt: isoInstantSchema.nullable(),
    executedById: uuidSchema.nullable(),
    status: e.m3RunStatusSchema,
    reportedCount: count.nullable(),
    retrievedCount: count.nullable(),
    newCount: count.nullable(),
    duplicateCount: count.nullable(),
    splitParentRunId: uuidSchema.nullable(),
    attempts: count,
    /** Code d'erreur technique, sans donnée personnelle. */
    error: z.string().max(500).nullable(),
    rawAttachmentId: uuidSchema.nullable(),
    evidenceAttachmentId: uuidSchema.nullable(),
    searchRecordId: uuidSchema.nullable(),
    countMismatchJustification: z.string().nullable(),
    deadlineId: uuidSchema.nullable(),
  })
  .strict();

const intervalSchema = z.object({ from: isoDateSchema, to: isoDateSchema }).strict();

/** Chaîne de requête de `GET /coverage`. */
export const m3CoverageQuerySchema = z
  .object({ substanceId: uuidSchema, from: isoDateSchema, to: isoDateSchema })
  .strict();

/** Réponse de `GET /coverage` (`coverageGaps` attendu vide). */
export const m3CoverageSchema = z
  .object({ intervals: z.array(intervalSchema), gaps: z.array(intervalSchema) })
  .strict();

// ───────────────────────────── Articles, tri, issues ─────────────────────────────

/** Chaîne de requête de `GET /articles` (`q` : titre et résumé seulement). */
export const m3ArticleListQuerySchema = pageRequestQuerySchema
  .extend({
    q: z.string().trim().min(1).max(200).optional(),
    substanceId: uuidSchema.optional(),
    decision: e.m3L1DecisionSchema.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict();

/** Auteur d'un article (métadonnée bibliographique publique, pas une PII). */
export const m3ArticleAuthorSchema = z
  .object({
    last: z.string().max(200),
    fore: z.string().max(200).optional(),
    affiliation: z.string().max(1000).optional(),
  })
  .strict();

/** Vue `Article`. */
export const m3ArticleSchema = z
  .object({
    id: uuidSchema,
    pmid: pmidSchema.nullable(),
    doi: z.string().nullable(),
    embasePui: z.string().nullable(),
    title: z.string(),
    abstract: z.string().nullable(),
    authors: z.array(m3ArticleAuthorSchema),
    correspondingAuthorContact: authorContactOutputSchema.nullable(),
    journal: z.string().nullable(),
    pubYear: z.number().int().nullable(),
    pubDate: z.string().nullable(),
    language: z.string().nullable(),
    publicationTypes: z.array(z.string()),
    isConferenceAbstract: z.boolean(),
    retracted: z.boolean(),
    firstRetrievedAt: isoInstantSchema,
    receivedByContractorAt: isoInstantSchema.nullable(),
    contractorPartnerId: uuidSchema.nullable(),
    metadataVersion: z.number().int().positive(),
  })
  .strict();

/** Corps de `POST /articles/manual` (tiers sous contrat : date de réception obligatoire). */
export const m3ManualArticleBodySchema = z
  .object({
    source: e.m3SourceCodeSchema,
    citation: title,
    title: title.optional(),
    pmid: pmidSchema.optional(),
    doi: doiSchema.optional(),
    embasePui: embasePuiSchema.optional(),
    isConferenceAbstract: z.boolean().default(false),
    receivedByContractorAt: isoInstantSchema.optional(),
    contractorPartnerId: uuidSchema.optional(),
    correspondingAuthorContact: authorContactInputSchema.optional(),
  })
  .strict()
  .refine(
    (b) => (b.contractorPartnerId === undefined) === (b.receivedByContractorAt === undefined),
    {
      message: 'tiers sous contrat : partenaire et date de réception ensemble',
      path: ['receivedByContractorAt'],
    },
  );

/** Chaîne de requête de `GET /screening/queue`. */
export const m3ScreeningQueueQuerySchema = z
  .object({
    level: e.m3ScreenLevelSchema,
    substanceId: uuidSchema.optional(),
    olderThanDays: z.coerce.number().int().min(0).max(365).optional(),
  })
  .strict();

/** Élément de la file de tri. */
export const m3ScreeningQueueItemSchema = z
  .object({
    articleId: uuidSchema,
    substanceId: uuidSchema,
    level: e.m3ScreenLevelSchema,
    title: z.string(),
    firstRetrievedAt: isoInstantSchema,
    dueAt: isoInstantSchema.nullable(),
    dedupeStatus: e.m3DedupeStatusSchema,
  })
  .strict();

/** Critères minimaux par patient (tri de niveau 2). */
export const m3CriteriaChecklistSchema = z.array(
  z
    .object({
      patientIndex: z.number().int().positive(),
      reporter: z.boolean(),
      patient: z.boolean(),
      product: z.boolean(),
      reaction: z.boolean(),
    })
    .strict(),
);

/** Corps de `POST /screening`. */
export const m3ScreeningBodySchema = z
  .object({
    articleId: uuidSchema,
    substanceId: uuidSchema,
    level: e.m3ScreenLevelSchema,
    l1Decision: e.m3L1DecisionSchema.optional(),
    notRelevantReason: e.m3NotRelevantReasonSchema.optional(),
    rationale: text,
    criteriaChecklist: m3CriteriaChecklistSchema.optional(),
  })
  .strict()
  .refine((b) => b.level !== 'L1' || b.l1Decision !== undefined, {
    message: 'décision de niveau 1 attendue',
    path: ['l1Decision'],
  })
  .refine((b) => b.l1Decision !== 'not_relevant' || b.notRelevantReason !== undefined, {
    message: 'motif obligatoire pour « non pertinent »',
    path: ['notRelevantReason'],
  });

/** Vue `Screening`. */
export const m3ScreeningSchema = z
  .object({
    id: uuidSchema,
    articleId: uuidSchema,
    substanceId: uuidSchema,
    level: e.m3ScreenLevelSchema,
    reviewerId: uuidSchema,
    decidedAt: isoInstantSchema,
    l1Decision: e.m3L1DecisionSchema.nullable(),
    notRelevantReason: e.m3NotRelevantReasonSchema.nullable(),
    rationale: z.string().nullable(),
    criteriaChecklist: m3CriteriaChecklistSchema.nullable(),
    qcSampled: z.boolean(),
    qcReviewerId: uuidSchema.nullable(),
    qcDecision: e.m3L1DecisionSchema.nullable(),
    qcAgree: z.boolean().nullable(),
    qcAt: isoInstantSchema.nullable(),
    supersededById: uuidSchema.nullable(),
  })
  .strict();

/** Entrée de l'assistant d'attribution du produit (§3.4, `attributeProduct`). */
export const m3AttributionInputSchema = z
  .object({
    sameActiveIngredient: z.boolean().optional(),
    authorSuspectsProduct: z.boolean().optional(),
    citedBrand: z.enum(['biomed', 'other_mah', 'licensor_identical', 'none']).optional(),
    eventCountryMarketedByBiomed: z.boolean().optional(),
    dosageFormMarketedByBiomed: z.boolean().optional(),
    exposureBeforeFirstSale: z.boolean().optional(),
  })
  .strict();

/** Issue proposée (jour 0 calculé par le serveur, §3.2). */
export const m3OutcomeProposalSchema = z
  .object({
    /**
     * Entrée de l'assistant d'attribution : le serveur calcule `presumedOwnProduct` et le critère
     * d'exclusion par `attributeProduct` (demande 2026-11-29-m3-montage-api §6). Absent : produit
     * présumé Biomed, marque non identifiée (valeur prudente, REQ-M3-011).
     */
    attribution: m3AttributionInputSchema.optional(),
    substanceId: uuidSchema,
    type: e.m3OutcomeTypeSchema,
    presentationIds: z.array(uuidSchema).default([]),
    patientIndex: z.number().int().positive().optional(),
    patientDescriptor: patientDescriptorSchema.optional(),
    missingCriterion: e.m3MissingCriterionSchema.optional(),
    exclusionCriterion: e.m3ExclusionCriterionSchema.optional(),
    summary: text.optional(),
    meddraPtCode: meddraCodeSchema.optional(),
  })
  .strict()
  .refine((o) => o.type !== 'invalid_case' || o.missingCriterion !== undefined, {
    message: 'critère manquant obligatoire pour un cas non valide',
    path: ['missingCriterion'],
  })
  .refine((o) => o.type !== 'excluded_not_own_product' || o.exclusionCriterion !== undefined, {
    message: 'critère d’exclusion obligatoire',
    path: ['exclusionCriterion'],
  });

/** Corps de `POST /articles/:id/outcomes`. */
export const m3OutcomesBodySchema = z.array(m3OutcomeProposalSchema).min(1).max(100);

/** Requête de `GET /outcomes`. */
export const m3OutcomeListQuerySchema = z
  .object({ substanceId: uuidSchema.optional(), type: e.m3OutcomeTypeSchema.optional() })
  .strict();

/** Vue `ArticleOutcome`. */
export const m3OutcomeSchema = z
  .object({
    id: uuidSchema,
    articleId: uuidSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    type: e.m3OutcomeTypeSchema,
    patientIndex: z.number().int().positive().nullable(),
    patientDescriptor: patientDescriptorSchema.nullable(),
    missingCriterion: e.m3MissingCriterionSchema.nullable(),
    exclusionCriterion: e.m3ExclusionCriterionSchema.nullable(),
    presumedOwnProduct: z.boolean(),
    day0: isoDateSchema.nullable(),
    day0Basis: e.m3Day0BasisSchema.nullable(),
    day0OverrideReason: z.string().nullable(),
    summary: z.string().nullable(),
    meddraPtCode: meddraCodeSchema.nullable(),
    meddraVersion: meddraVersionSchema.nullable(),
    proposedById: uuidSchema,
    confirmedById: uuidSchema.nullable(),
    confirmedAt: isoInstantSchema.nullable(),
    handoffStatus: e.m3HandoffStatusSchema.nullable(),
    m1CaseId: uuidSchema.nullable(),
    m2SignalId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /outcomes/:id/confirm` (PSQ, e-sign `reviewed` ; jour 0 modifié : motif). */
export const m3OutcomeConfirmBodySchema = z
  .object({
    day0Override: isoDateSchema.optional(),
    reason: reasonSchema.optional(),
    esign: esignProofSchema,
  })
  .strict()
  .refine((b) => b.day0Override === undefined || b.reason !== undefined, {
    message: 'motif obligatoire pour modifier le jour 0',
    path: ['reason'],
  });

/** Réponse de `POST /outcomes/:id/handoff`. */
export const m3HandoffResultSchema = z.object({ m1CaseId: uuidSchema }).strict();

/** Article et ses tris, issues et copies (`GET /articles/:id`). */
export const m3ArticleDetailSchema = m3ArticleSchema
  .extend({
    screenings: z.array(m3ScreeningSchema),
    outcomes: z.array(m3OutcomeSchema),
    copyIds: z.array(uuidSchema),
  })
  .strict();

// ───────────────────────────── Textes intégraux et licences ─────────────────────────────

/** Corps de `POST /articles/:id/copies` (voie d'obtention ou licence obligatoire, §3.5). */
export const m3ArticleCopyBodySchema = z
  .object({
    fileId: uuidSchema.optional(),
    acquisitionChannel: e.m3AcquisitionChannelSchema,
    licenceId: uuidSchema.optional(),
    openAccessLicence: z.string().trim().min(1).max(100).optional(),
    cost: z
      .string()
      .regex(/^\d+(?:\.\d{1,2})?$/)
      .optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    requestedAt: isoInstantSchema.optional(),
    receivedAt: isoInstantSchema.optional(),
    translationFileId: uuidSchema.optional(),
  })
  .strict()
  .refine(
    (b) =>
      b.fileId === undefined ||
      b.licenceId !== undefined ||
      b.openAccessLicence !== undefined ||
      b.acquisitionChannel !== 'open_access',
    { message: 'licence ouverte ou référence de licence attendue', path: ['licenceId'] },
  );

/** Vue `ArticleCopy`. */
export const m3ArticleCopySchema = z
  .object({
    id: uuidSchema,
    articleId: uuidSchema,
    attachmentId: uuidSchema.nullable(),
    acquisitionChannel: e.m3AcquisitionChannelSchema.nullable(),
    licenceId: uuidSchema.nullable(),
    openAccessLicence: z.string().nullable(),
    requestedAt: isoInstantSchema.nullable(),
    receivedAt: isoInstantSchema.nullable(),
    cost: z.string().nullable(),
    currency: z.string().nullable(),
    restrictions: z.string().nullable(),
    sharedWithHcAt: isoInstantSchema.nullable(),
    sharedWithHcRequestRef: z.string().nullable(),
    translationAttachmentId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /copies/:id/share-with-hc` (journalisé avec la licence qui l'autorise). */
export const m3ShareWithHcBodySchema = z
  .object({ hcRequestRef: z.string().trim().min(1).max(100) })
  .strict();

/** Corps de `POST /licences`. */
export const m3LicenceBodySchema = z
  .object({
    provider: z.string().trim().min(1).max(200),
    scope: z.string().trim().min(1).max(200),
    allowsRegulatorySharing: z.boolean(),
    maxRetentionYears: z.number().int().positive().nullable(),
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
    contractDocumentId: uuidSchema,
  })
  .strict();

/** Vue `CopyrightLicence` (conflit avec la conservation de 25 ans signalé). */
export const m3LicenceSchema = z
  .object({
    id: uuidSchema,
    provider: z.string(),
    scope: z.string(),
    allowsRegulatorySharing: z.boolean(),
    maxRetentionYears: z.number().int().positive().nullable(),
    validFrom: isoDateSchema,
    validTo: isoDateSchema.nullable(),
    contractDocumentId: uuidSchema,
    /** `maxRetentionYears` < 25 : conflit avec `M3_LIT_RETENTION_25Y` (QO 6). */
    retentionConflict: z.boolean(),
  })
  .strict();

// ───────────────────────────── Sources locales et contrôle qualité ─────────────────────────────

/** Corps de `POST /local-sources/:id/reviews`. */
export const m3LocalSourceReviewBodySchema = z
  .object({
    issueLabel: z.string().trim().min(1).max(200),
    articlesFound: count,
    evidenceFileId: uuidSchema.optional(),
    articles: z
      .array(z.object({ citation: title, doi: doiSchema.optional() }).strict())
      .default([]),
  })
  .strict();

/** Vue `LocalSourceReview`. */
export const m3LocalSourceReviewSchema = z
  .object({
    id: uuidSchema,
    sourceId: uuidSchema,
    issueLabel: z.string(),
    reviewedAt: isoInstantSchema,
    reviewerId: uuidSchema,
    articlesFound: count,
    searchRecordId: uuidSchema,
    evidenceAttachmentId: uuidSchema.nullable(),
  })
  .strict();

/** Chaîne de requête de `GET /qc/samples`. */
export const m3QcSampleQuerySchema = z
  .object({ month: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/) })
  .strict();

/** Échantillon du contrôle qualité d'un mois. */
export const m3QcSampleSchema = z
  .object({
    month: z.string(),
    rate: z.number().gt(0).lte(1),
    screeningIds: z.array(uuidSchema),
    reviewed: count,
  })
  .strict();

/** Corps de `POST /qc/samples` (second réviseur ≠ auteur de la décision L1). */
export const m3QcDecisionBodySchema = z
  .object({ screeningId: uuidSchema, qcDecision: e.m3L1DecisionSchema })
  .strict();

// ───────────────────────────── Synthèse de période (M2), indicateurs, preuves ─────────────────────────────

/**
 * Chaîne de requête de `GET /period-summary` (compte de service M2). `asOf` facultatif : même
 * `asOf`, même résultat (seules les décisions confirmées avant `asOf` sont lues).
 */
export const m3PeriodSummaryQuerySchema = z
  .object({
    substanceId: uuidSchema,
    from: isoDateSchema,
    to: isoDateSchema,
    asOf: isoInstantSchema.optional(),
  })
  .strict();

/** Réponse de `GET /period-summary` : **aucune PII** (identifiants, comptes, codes, citations). */
export const m3PeriodSummarySchema = z
  .object({
    substanceId: uuidSchema,
    from: isoDateSchema,
    to: isoDateSchema,
    asOf: isoInstantSchema,
    coverageOk: z.boolean(),
    gaps: z.array(intervalSchema),
    runs: z.array(
      z
        .object({
          runId: uuidSchema,
          sourceCode: e.m3SourceCodeSchema,
          windowFrom: isoDateSchema,
          windowTo: isoDateSchema,
          retrievedCount: count,
          searchRecordId: uuidSchema,
        })
        .strict(),
    ),
    cases: z.array(
      z
        .object({ outcomeId: uuidSchema, m1CaseId: uuidSchema.nullable(), day0: isoDateSchema })
        .strict(),
    ),
    signals: z.array(
      z
        .object({ outcomeId: uuidSchema, m2SignalId: uuidSchema.nullable(), citation: title })
        .strict(),
    ),
    findings: z.array(
      z.object({ outcomeId: uuidSchema, type: e.m3OutcomeTypeSchema, citation: title }).strict(),
    ),
    secondaryStudies: z.array(z.object({ outcomeId: uuidSchema, citation: title }).strict()),
  })
  .strict();

/** Chaîne de requête de `GET /kpis`. */
export const m3KpiQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, substanceId: uuidSchema.optional() })
  .strict();

/** Réponse de `GET /kpis` (indicateurs §9, sans PII). */
export const m3KpiResponseSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    kpis: z.array(
      z
        .object({
          code: z.string().regex(/^[a-z][a-z0-9_]*$/),
          numerator: count,
          denominator: count,
          rate: z.number().min(0).max(1).nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /evidence-packages`. */
export const m3EvidencePackageBodySchema = z
  .object({ substanceId: uuidSchema.optional(), from: isoDateSchema, to: isoDateSchema })
  .strict();
