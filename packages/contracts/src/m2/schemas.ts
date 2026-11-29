/**
 * DTO de l'API REST de M2 (`/api/v1/m2/...`, `M2_rapports_signaux.md` §7) : corps d'entrée,
 * chaînes de requête et vues, en schémas Zod stricts.
 *
 * **PII : aucune** (M2 §5) : M2 ne stocke ni nom, ni initiales, ni date de naissance, ni
 * coordonnées de patient ou de déclarant ; les listings de cas ne portent que l'identifiant M1,
 * l'âge, le sexe, le pays et les termes MedDRA (API agrégée de M1, sans PII). Aucun champ n'est
 * donc marqué `pii()` ; le test `test/m2` vérifie qu'aucun schéma n'en porte.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  localeSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { esignProofSchema } from '../esign.js';
import { submissionChannelSchema } from '../enums.js';
import { countryCodeSchema } from '../referentials.js';
import { RULE_CODE_PATTERN, deadlineViewSchema } from '../deadlines.js';
import { meddraCodeSchema, meddraVersionSchema } from '../m1/pii.js';
import * as e from './enums.js';

// ───────────────────────────── Éléments communs ─────────────────────────────

/** Texte métier court (titre, libellé). */
const title = z.string().trim().min(1).max(500);
/** Texte métier long (justification, évaluation) ; jamais de PII (M2 §5). */
const text = z.string().trim().min(1).max(10_000);
const count = z.number().int().nonnegative();
/** Numéro lisible M2 (`BIO-ASR-2027-0001`, `BIO-SIG-…`, `BIO-FA-…`, `BIO-RMP-…`…). */
export const m2NumberSchema = z
  .string()
  .regex(/^BIO-(ASR|IRSR|HCR|SIG|FA|SCN|RMP|HPRC)-\d{4}-\d{4,6}$/, 'numéro M2 attendu');
/** Code d'autorité étrangère (ex. `FDA`, `EMA`, `TGA`). */
export const m2AuthorityCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,15}$/);
/** Code de gabarit (ex. `TPL-M2-ASR-CA`). */
export const m2TemplateCodeSchema = z.string().regex(/^TPL-M2-[A-Z0-9-]+$/);
/** Code de règle M2 (`M2_…`). */
export const m2RuleCodeSchema = z
  .string()
  .regex(RULE_CODE_PATTERN)
  .refine((c) => c.startsWith('M2_'), 'règle M2 attendue');
/** Référence de source d'un signal ou d'une action : `{module, entityType, entityId}`. */
export const m2EntityRefSchema = z
  .object({
    module: z.enum(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']),
    entityType: z.string().regex(/^[a-z][a-z0-9_]*$/),
    entityId: uuidSchema,
  })
  .strict();
/** Paramètre `:id`. */
export const m2IdParamsSchema = z.object({ id: uuidSchema }).strict();
/** Paramètre `:substanceId`. */
export const m2SubstanceParamsSchema = z.object({ substanceId: uuidSchema }).strict();
/** Paramètres `:id` et `:snapshotId`. */
export const m2SnapshotParamsSchema = z.object({ id: uuidSchema, snapshotId: uuidSchema }).strict();
/** Paramètres `:id` et `:actionId`. */
export const m2ActionParamsSchema = z.object({ id: uuidSchema, actionId: uuidSchema }).strict();
/** Paramètre `:code` d'une autorité étrangère. */
export const m2AuthorityParamsSchema = z.object({ code: m2AuthorityCodeSchema }).strict();
/** Réponse « soumission créée dans M6 » (INT-02). */
export const m2SubmissionCreatedSchema = z.object({ submissionId: uuidSchema }).strict();
/** Réponse « document créé ». */
export const m2DocumentCreatedSchema = z.object({ documentId: uuidSchema }).strict();
const audit = {
  createdAt: isoInstantSchema,
  updatedAt: isoInstantSchema,
};

// ───────────────────────────── Référentiel et calendriers ─────────────────────────────

/** Corps de `PUT /reference-dates/:substanceId`. */
export const m2ReferenceDateBodySchema = z
  .object({
    ibd: isoDateSchema,
    ibdSource: e.m2IbdSourceSchema,
    evidenceAttachmentId: uuidSchema,
    eurdDlpFrequencyMonths: z.number().int().min(1).max(60).optional(),
    canadianAuthorizationDate: isoDateSchema.optional(),
    notes: text.optional(),
  })
  .strict();

/** Vue `ReferenceDate`. */
export const m2ReferenceDateSchema = z
  .object({
    id: uuidSchema,
    substanceId: uuidSchema,
    ibd: isoDateSchema.nullable(),
    ibdSource: e.m2IbdSourceSchema.nullable(),
    eurdDlpFrequencyMonths: z.number().int().positive().nullable(),
    evidenceAttachmentId: uuidSchema.nullable(),
    canadianAuthorizationDate: isoDateSchema.nullable(),
    notes: z.string().nullable(),
    ...audit,
  })
  .strict();

/** Chaîne de requête de `GET /schedules`. */
export const m2ScheduleListQuerySchema = pageRequestQuerySchema
  .extend({ substanceId: uuidSchema.optional() })
  .strict();

/** Corps de `POST /schedules` (justification obligatoire si l'ancre n'est pas l'IBD). */
export const m2ScheduleCreateBodySchema = z
  .object({
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).min(1),
    anchor: e.m2ScheduleAnchorSchema,
    anchorDate: isoDateSchema,
    firstPeriodStart: isoDateSchema,
    periodMonths: z.union([z.literal(6), z.literal(12)]).default(12),
    defaultFormat: e.m2ReportFormatSchema,
    contractedPartnerId: uuidSchema.optional(),
    justification: text.optional(),
  })
  .strict()
  .refine((s) => s.anchor === 'ibd' || s.justification !== undefined, {
    message: 'justification obligatoire si l’ancre n’est pas l’IBD',
    path: ['justification'],
  });

/** Vue `Schedule`. */
export const m2ScheduleSchema = z
  .object({
    id: uuidSchema,
    substanceId: uuidSchema,
    productIds: z.array(uuidSchema),
    presentationIds: z.array(uuidSchema),
    anchor: e.m2ScheduleAnchorSchema,
    anchorDate: isoDateSchema,
    periodMonths: z.number().int().min(1).max(12),
    firstPeriodStart: isoDateSchema,
    defaultFormat: e.m2ReportFormatSchema,
    contractedPartnerId: uuidSchema.nullable(),
    justification: z.string().nullable(),
    approvedDocumentVersionId: uuidSchema.nullable(),
    /** Approbation signée (`approved`, pv_head) de l'instantané du calendrier (M2-03). */
    approvedAt: isoInstantSchema.nullable().optional(),
    approvedSignatureId: uuidSchema.nullable().optional(),
    active: z.boolean(),
    ...audit,
  })
  .strict();

/** Chaîne de requête de `GET /schedules/:id/periods`. */
export const m2PeriodsQuerySchema = z
  .object({ count: z.coerce.number().int().min(1).max(50).default(10) })
  .strict();

const periodSchema = z
  .object({ index: z.number().int().positive(), start: isoDateSchema, end: isoDateSchema })
  .strict();

/** Réponse de `GET /schedules/:id/periods` : périodes et écarts (`computePeriods`, `findPeriodGaps`). */
export const m2PeriodsResponseSchema = z
  .object({
    periods: z.array(periodSchema),
    gaps: z.array(
      z
        .object({
          index: z.number().int().positive(),
          expectedStart: isoDateSchema,
          actualStart: isoDateSchema,
          kind: z.enum(['gap', 'overlap', 'inverted']),
        })
        .strict(),
    ),
  })
  .strict();

/**
 * Corps de `POST …/sign-challenge` (DC-M0-ESIGN : le défi est créé par M2, qui calcule
 * l'instantané ou désigne la version de document côté serveur).
 */
export const m2SignChallengeBodySchema = z
  .object({ meaning: z.enum(['authored', 'reviewed', 'approved']) })
  .strict();

/** Corps d'un endpoint qui signe : preuve e-sign seule. */
export const m2EsignBodySchema = z.object({ esign: esignProofSchema }).strict();

// ───────────────────────────── Jeux d'exposition ─────────────────────────────

/** Métadonnées du jeu d'exposition (`POST /exposure-datasets`, CSV téléversé par M0). */
export const m2ExposureDatasetCreateBodySchema = z
  .object({
    /** Fichier CSV téléversé par `POST /api/v1/m0/files`. */
    fileId: uuidSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).default([]),
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    /** `CA`, `WW` ou code ISO 3166. */
    region: z.string().regex(/^(?:CA|WW|[A-Z]{2})$/),
    source: e.m2ExposureSourceSchema,
    method: e.m2ExposureMethodSchema,
    /** Méthode et limites (REQ-M2-034). */
    assumptions: text,
    /**
     * Méthode `patient_years_from_ddd` (M2-05) : DDD de l'OMS et teneur d'une unité, dans la même
     * unité (`dddUnit`, ex. `mg`). Absentes : exposition « non disponible » (QO-65).
     */
    dddValue: z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .optional(),
    dddUnit: z.string().trim().min(1).max(16).optional(),
    strengthPerUnit: z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .optional(),
  })
  .strict()
  .refine((d) => d.periodEnd >= d.periodStart, {
    message: 'periodEnd ≥ periodStart',
    path: ['periodEnd'],
  });

const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/, 'décimal en chaîne attendu');

/** Vue `ExposureDataset`. */
export const m2ExposureDatasetSchema = z
  .object({
    id: uuidSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    region: z.string(),
    source: e.m2ExposureSourceSchema,
    method: e.m2ExposureMethodSchema,
    unitsSold: decimal.nullable(),
    dddValue: decimal.nullable(),
    dddUnit: z.string().max(16).nullable(),
    strengthPerUnit: decimal.nullable(),
    patientYears: decimal.nullable(),
    patients: count.nullable(),
    prescriptions: count.nullable(),
    assumptions: z.string(),
    sourceAttachmentId: uuidSchema,
    validatedById: uuidSchema.nullable(),
    validatedAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

// ───────────────────────────── Rapports ─────────────────────────────

/** Chaîne de requête de `GET /reports`. */
export const m2ReportListQuerySchema = pageRequestQuerySchema
  .extend({
    status: e.m2ReportStatusSchema.optional(),
    substanceId: uuidSchema.optional(),
    type: e.m2ReportTypeSchema.optional(),
    dueBefore: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /reports` (RSSP à la demande de Santé Canada). */
export const m2ReportCreateBodySchema = z
  .object({
    type: z.literal('irsr'),
    hcRequestId: uuidSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).min(1),
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    format: e.m2ReportFormatSchema,
  })
  .strict();

/** Vue `Report`. */
export const m2ReportSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    type: e.m2ReportTypeSchema,
    scheduleId: uuidSchema.nullable(),
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    format: e.m2ReportFormatSchema,
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    dataLockedAt: isoInstantSchema.nullable(),
    status: e.m2ReportStatusSchema,
    documentId: uuidSchema.nullable(),
    finalVersionId: uuidSchema.nullable(),
    noteToReviewerVersionId: uuidSchema.nullable(),
    rsiDocumentVersionId: uuidSchema.nullable(),
    licensorPbrerAttachmentId: uuidSchema.nullable(),
    foreignReviewAttachmentIds: z.array(uuidSchema),
    sigChangeConclusion: e.m2SigChangeConclusionSchema,
    sigChangeRationale: z.string().nullable(),
    language: localeSchema,
    hcRequestId: uuidSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    retentionUntil: isoDateSchema.nullable(),
    ...audit,
  })
  .strict();

/** Vue `Report` + échéances (`GET /reports/:id`). */
export const m2ReportDetailSchema = m2ReportSchema
  .extend({ deadlines: z.array(deadlineViewSchema) })
  .strict();

/** Corps de `POST /reports/:id/compile`. */
export const m2ReportCompileBodySchema = z
  .object({
    exposureDatasetIds: z.array(uuidSchema),
    /** Justification si aucune exposition validée n'est disponible. */
    exposureUnavailableJustification: text.optional(),
  })
  .strict()
  .refine(
    (b) => b.exposureDatasetIds.length > 0 || b.exposureUnavailableJustification !== undefined,
    { message: 'jeu d’exposition ou justification attendu', path: ['exposureDatasetIds'] },
  );

/** Instantané de compilation (sans PII : identifiants M1, comptes, termes MedDRA). */
export const m2CompilationSnapshotSchema = z
  .object({
    id: uuidSchema,
    reportId: uuidSchema,
    createdById: uuidSchema,
    /** Filtres exacts envoyés à `GET /api/v1/m1/aggregate/cases` (dont `asOf`). */
    m1Query: z
      .object({
        substanceId: uuidSchema.optional(),
        receivedFrom: isoDateSchema,
        receivedTo: isoDateSchema,
        asOf: isoInstantSchema,
      })
      .strict(),
    m1CaseIds: z.array(uuidSchema),
    intervalCaseCount: count,
    cumulativeCaseCount: count,
    exposureDatasetIds: z.array(uuidSchema),
    meddraVersion: meddraVersionSchema,
    sha256: sha256HexSchema,
    createdAt: isoInstantSchema,
  })
  .strict();

/** Chaîne de requête de `GET /reports/:id/compilation/:snapshotId`. */
export const m2CompilationQuerySchema = z
  .object({ format: z.enum(['json', 'docx', 'pdfa']).default('json') })
  .strict();

/** Corps de `POST /reports/:id/document`. */
export const m2ReportDocumentBodySchema = z
  .object({ templateCode: m2TemplateCodeSchema, language: localeSchema })
  .strict();

/** Corps de `POST /reports/:id/significant-change`. */
export const m2SignificantChangeConclusionBodySchema = z
  .object({ conclusion: e.m2SigChangeConclusionSchema.exclude(['pending']), rationale: text })
  .strict();

/** Réponse de `POST /reports/:id/significant-change`. */
export const m2SignificantChangeConclusionResultSchema = z
  .object({ report: m2ReportSchema, noticeId: uuidSchema.optional() })
  .strict();

/** Corps d'une transition d'état (`/transition`) : état cible, motif, preuve e-sign au besoin. */
export function m2TransitionBodySchema<T extends z.ZodTypeAny>(to: T) {
  return z
    .object({ to, reason: reasonSchema.optional(), esign: esignProofSchema.optional() })
    .strict();
}

/** Corps de `POST /reports/:id/transition`. */
export const m2ReportTransitionBodySchema = m2TransitionBodySchema(e.m2ReportStatusSchema);

/** Corps de `POST /reports/:id/submit` (demande à M6 : `POST /api/v1/m6/submissions`). */
export const m2ReportSubmitBodySchema = z
  .object({ hcRequestId: uuidSchema.optional(), channel: submissionChannelSchema })
  .strict();

// ───────────────────────────── Demandes de Santé Canada ─────────────────────────────

/** Chaîne de requête de `GET /hc-requests`. */
export const m2HcRequestListQuerySchema = pageRequestQuerySchema
  .extend({
    status: e.m2HcRequestStatusSchema.optional(),
    type: e.m2HcRequestTypeSchema.optional(),
    substanceId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /hc-requests` (sans `dueAt` : échéance provisoire, à confirmer). */
export const m2HcRequestCreateBodySchema = z
  .object({
    type: e.m2HcRequestTypeSchema,
    legalBasis: z.string().trim().min(1).max(40),
    letterAttachmentId: uuidSchema,
    letterDate: isoDateSchema,
    receivedAt: isoInstantSchema,
    dueAt: isoInstantSchema.optional(),
    substanceId: uuidSchema.optional(),
    presentationIds: z.array(uuidSchema).default([]),
    scope: text,
    requestedFormat: z.string().trim().min(1).max(100).optional(),
    periodStart: isoDateSchema.optional(),
    periodEnd: isoDateSchema.optional(),
    seriousImminentRisk: z.boolean().default(false),
  })
  .strict();

/** Corps de `PATCH /hc-requests/:id`. */
export const m2HcRequestPatchBodySchema = z
  .object({
    dueAt: isoInstantSchema.optional(),
    seriousImminentRisk: z.boolean().optional(),
    status: e.m2HcRequestStatusSchema.optional(),
    hearingCommentsSentAt: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /hc-requests/:id/link-report`. */
export const m2HcRequestLinkReportBodySchema = z.object({ reportId: uuidSchema }).strict();

/** Vue `HcRequest`. */
export const m2HcRequestSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    type: e.m2HcRequestTypeSchema,
    legalBasis: z.string(),
    letterAttachmentId: uuidSchema,
    letterDate: isoDateSchema,
    receivedAt: isoInstantSchema,
    substanceId: uuidSchema.nullable(),
    presentationIds: z.array(uuidSchema),
    scope: z.string(),
    requestedFormat: z.string().nullable(),
    periodStart: isoDateSchema.nullable(),
    periodEnd: isoDateSchema.nullable(),
    dueAt: isoInstantSchema.nullable(),
    dueIsProvisional: z.boolean(),
    seriousImminentRisk: z.boolean(),
    /** Moins de 30 j sans `seriousImminentRisk` (avertissement, REQ-M2-011). */
    shortNoticeWarning: z.boolean(),
    hearingCommentsSentAt: isoInstantSchema.nullable(),
    status: e.m2HcRequestStatusSchema,
    deadlineId: uuidSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    closedAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

// ───────────────────────────── Signaux ─────────────────────────────

/** Chaîne de requête de `GET /signals`. */
export const m2SignalListQuerySchema = pageRequestQuerySchema
  .extend({
    status: e.m2SignalStatusSchema.optional(),
    substanceId: uuidSchema.optional(),
    priority: e.m2PrioritySchema.optional(),
  })
  .strict();

/** Corps de `POST /signals`. */
export const m2SignalCreateBodySchema = z
  .object({
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).default([]),
    title,
    meddraPtCode: meddraCodeSchema,
    meddraVersion: meddraVersionSchema.optional(),
    sourceType: e.m2SignalSourceSchema,
    sourceRefs: z.array(m2EntityRefSchema).default([]),
    emergingIssue: z.boolean().default(false),
  })
  .strict();

/** Corps de `POST /signals/:id/validate` (PSQ, e-sign `reviewed`). */
export const m2SignalValidateBodySchema = z
  .object({
    validated: z.boolean(),
    rationale: text,
    priority: e.m2PrioritySchema.optional(),
    /** Grille de priorisation (GVP IX) : critère → score. */
    priorityCriteria: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), z.number().int()).optional(),
    esign: esignProofSchema,
  })
  .strict()
  .refine((b) => !b.validated || b.priority !== undefined, {
    message: 'priorité obligatoire pour un signal validé',
    path: ['priority'],
  });

/** Corps de `POST /signals/:id/assess` (PSQ). */
export const m2SignalAssessBodySchema = z
  .object({ assessmentDocumentVersionId: uuidSchema, conclusion: e.m2SignalConclusionSchema })
  .strict();

/** Action d'un signal (entrée). */
export const m2SignalActionBodySchema = z
  .object({
    type: e.m2ActionTypeSchema,
    description: text,
    ownerId: uuidSchema,
    dueAt: isoInstantSchema.optional(),
    linkedEntityRef: m2EntityRefSchema.optional(),
  })
  .strict();

/** Corps de `PATCH /signals/:id/actions/:actionId`. */
export const m2SignalActionPatchBodySchema = z
  .object({
    description: text.optional(),
    ownerId: uuidSchema.optional(),
    dueAt: isoInstantSchema.optional(),
    status: e.m2ActionStatusSchema.optional(),
    reason: reasonSchema.optional(),
  })
  .strict();

/** Vue `SignalAction`. */
export const m2SignalActionSchema = z
  .object({
    id: uuidSchema,
    signalId: uuidSchema,
    type: e.m2ActionTypeSchema,
    description: z.string(),
    ownerId: uuidSchema,
    dueAt: isoInstantSchema.nullable(),
    status: e.m2ActionStatusSchema,
    completedAt: isoInstantSchema.nullable(),
    linkedEntityRef: m2EntityRefSchema.nullable(),
  })
  .strict();

/** Corps de `POST /signals/:id/decide` (pv_head, e-sign `approved`). */
export const m2SignalDecideBodySchema = z
  .object({
    decisionRationale: text,
    conclusion: e.m2SignalConclusionSchema,
    actions: z.array(m2SignalActionBodySchema),
    esign: esignProofSchema,
  })
  .strict();

/** Corps de `POST /signals/:id/close`. */
export const m2SignalCloseBodySchema = z.object({ rationale: text }).strict();

/** Corps de `POST /signals/:id/reopen`. */
export const m2SignalReopenBodySchema = z
  .object({ reason: reasonSchema, newInformationRef: m2EntityRefSchema })
  .strict();

/** Vue `Signal`. */
export const m2SignalSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    title: z.string(),
    meddraPtCode: meddraCodeSchema.nullable(),
    meddraVersion: meddraVersionSchema.nullable(),
    sourceType: e.m2SignalSourceSchema,
    sourceRefs: z.array(m2EntityRefSchema),
    detectedAt: isoInstantSchema,
    status: e.m2SignalStatusSchema,
    validationRationale: z.string().nullable(),
    validatedAt: isoInstantSchema.nullable(),
    validationSignatureId: uuidSchema.nullable(),
    priority: e.m2PrioritySchema.nullable(),
    priorityScore: z.number().int().nullable(),
    emergingIssue: z.boolean(),
    assessmentDocumentId: uuidSchema.nullable(),
    conclusion: e.m2SignalConclusionSchema.nullable(),
    decisionRationale: z.string().nullable(),
    decidedAt: isoInstantSchema.nullable(),
    decisionSignatureId: uuidSchema.nullable(),
    closedAt: isoInstantSchema.nullable(),
    reopenCount: count,
    licensorInformedAt: isoInstantSchema.nullable(),
    nextReviewAt: isoInstantSchema.nullable(),
    actions: z.array(m2SignalActionSchema),
    ...audit,
  })
  .strict();

// ───────────────────────────── Détection ─────────────────────────────

/** Corps de `POST /detection-rules` (PRR et ROR désactivés par défaut : flag). */
export const m2DetectionRuleBodySchema = z
  .object({
    substanceId: uuidSchema.optional(),
    method: e.m2DetectionMethodSchema,
    params: z.record(
      z.string().regex(/^[a-z][a-zA-Z0-9_]*$/),
      z.union([z.number(), z.boolean(), z.string().max(100)]),
    ),
    cadenceDays: z.number().int().min(1).max(365),
    justification: text,
  })
  .strict();

/** Vue `DetectionRule`. */
export const m2DetectionRuleSchema = z
  .object({
    id: uuidSchema,
    substanceId: uuidSchema.nullable(),
    method: e.m2DetectionMethodSchema,
    params: z.record(z.string(), z.union([z.number(), z.boolean(), z.string()])),
    cadenceDays: z.number().int().positive(),
    justification: z.string(),
    active: z.boolean(),
    approvedVersionId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /detection-runs`. */
export const m2DetectionRunBodySchema = z
  .object({ ruleId: uuidSchema, periodStart: isoDateSchema, periodEnd: isoDateSchema })
  .strict();

/** Résultat d'un PT dans une exécution de détection. */
export const m2DetectionResultSchema = z
  .object({
    ptCode: meddraCodeSchema,
    observed: count,
    expected: z.number().nonnegative().optional(),
    score: z.number().optional(),
    exceeded: z.boolean(),
  })
  .strict();

/** Vue `DetectionRun`. */
export const m2DetectionRunSchema = z
  .object({
    id: uuidSchema,
    ruleId: uuidSchema,
    substanceId: uuidSchema,
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    runAt: isoInstantSchema,
    inputHash: sha256HexSchema,
    results: z.array(m2DetectionResultSchema),
    candidatesCreated: count,
    reviewerId: uuidSchema.nullable(),
    reviewedAt: isoInstantSchema.nullable(),
    reviewConclusion: z.string().nullable(),
  })
  .strict();

/** Chaîne de requête de `GET /detection-runs` (journal d'exécution). */
export const m2DetectionRunListQuerySchema = pageRequestQuerySchema
  .extend({ ruleId: uuidSchema.optional(), substanceId: uuidSchema.optional() })
  .strict();

/** Corps de `POST /detection-runs/:id/review` (PSQ). */
export const m2DetectionRunReviewBodySchema = z
  .object({
    conclusion: text,
    createSignals: z.array(
      z
        .object({ ptCode: meddraCodeSchema, title, emergingIssue: z.boolean().default(false) })
        .strict(),
    ),
  })
  .strict();

// ───────────────────────────── Réunions d'innocuité ─────────────────────────────

/** Corps de `POST /safety-meetings`. */
export const m2SafetyMeetingBodySchema = z
  .object({
    heldAt: isoInstantSchema,
    attendeeIds: z.array(uuidSchema).min(1),
    signalIds: z.array(uuidSchema),
    minutesDocumentId: uuidSchema.optional(),
  })
  .strict();

/** Vue `SafetyMeeting`. */
export const m2SafetyMeetingSchema = z
  .object({
    id: uuidSchema,
    heldAt: isoInstantSchema,
    attendeeIds: z.array(uuidSchema),
    signalIds: z.array(uuidSchema),
    minutesDocumentId: uuidSchema.nullable(),
    /** Procès-verbal signé (version `signed` ou `approved`), si connu. */
    minutesSigned: z.boolean().optional(),
    ...audit,
  })
  .strict();

/** Ordre du jour généré d'une réunion d'innocuité (signaux à revoir, §3.3 étape 7). */
export const m2SafetyMeetingAgendaSchema = z
  .object({
    asOf: isoInstantSchema,
    lastMeetingAt: isoInstantSchema.nullable(),
    nextMeetingDueAt: isoInstantSchema.nullable(),
    items: z.array(
      z
        .object({
          signalId: uuidSchema,
          number: m2NumberSchema,
          title: z.string(),
          status: e.m2SignalStatusSchema,
          priority: e.m2PrioritySchema.nullable(),
          /** Motif d'inscription : signal ouvert, décision ou clôture depuis la dernière réunion. */
          reason: z.enum(['open', 'decided_since_last', 'closed_since_last', 'overdue']),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /safety-meetings/:id/minutes` (procès-verbal `TPL-M2-MINUTES`). */
export const m2SafetyMeetingMinutesBodySchema = z
  .object({ language: localeSchema.default('fr'), decisions: text })
  .strict();

// ───────────────────────────── Autorités et veille étrangères ─────────────────────────────

/** Corps de `PUT /foreign-authorities/:code` (`checkEveryHours` ≤ 72, imposé par validation). */
export const m2ForeignAuthorityBodySchema = z
  .object({
    method: e.m2WatchMethodSchema,
    sourceUrls: z.array(z.string().url()).max(20),
    checkEveryHours: z.number().int().min(1).max(72),
    active: z.boolean(),
    inactiveJustification: text.optional(),
  })
  .strict()
  .refine((a) => a.active || a.inactiveJustification !== undefined, {
    message: 'justification obligatoire pour une autorité inactive',
    path: ['inactiveJustification'],
  });

/** Vue `ForeignAuthority`. */
export const m2ForeignAuthoritySchema = z
  .object({
    id: uuidSchema,
    code: m2AuthorityCodeSchema,
    name: z.string(),
    country: countryCodeSchema,
    partA: z.boolean(),
    partB: z.boolean(),
    partC: z.boolean(),
    humanDrugs: z.boolean(),
    method: e.m2WatchMethodSchema,
    sourceUrls: z.array(z.string()),
    checkEveryHours: z.number().int().min(1).max(72),
    hcListVersion: isoDateSchema,
    active: z.boolean(),
    inactiveJustification: z.string().nullable(),
    /** Dernière exécution (grille de l'écran de veille). */
    lastRunAt: isoInstantSchema.nullable().optional(),
    lastRunStatus: e.m2WatchRunStatusSchema.nullable().optional(),
    /** Échéance du cycle en cours (`M2_FOREIGN_WATCH_CYCLE`). */
    nextDueAt: isoInstantSchema.nullable().optional(),
  })
  .strict();

/** Corps de `POST /foreign-watch/inbox/:id/dismiss` (élément écarté au tri). */
export const m2ForeignWatchItemDismissBodySchema = z.object({ reason: text }).strict();

/** Corps de `POST /foreign-watch-runs` (revue manuelle avec preuve). */
export const m2ForeignWatchRunBodySchema = z
  .object({
    authorityId: uuidSchema,
    windowFrom: isoInstantSchema,
    windowTo: isoInstantSchema,
    itemsScanned: count,
    itemsMatched: count,
    evidenceAttachmentId: uuidSchema,
  })
  .strict();

/** Vue `ForeignWatchRun` (le `SearchRecord` est créé dans la transaction, DC-M3-03). */
export const m2ForeignWatchRunSchema = z
  .object({
    id: uuidSchema,
    authorityId: uuidSchema,
    runAt: isoInstantSchema,
    windowFrom: isoInstantSchema,
    windowTo: isoInstantSchema,
    method: e.m2WatchMethodSchema,
    itemsScanned: count,
    itemsMatched: count,
    status: e.m2WatchRunStatusSchema,
    /** Code d'erreur technique (jamais de donnée personnelle). */
    error: z.string().max(500).nullable(),
    reviewerId: uuidSchema.nullable(),
    searchRecordId: uuidSchema,
    evidenceAttachmentId: uuidSchema.nullable(),
  })
  .strict();

/** Chaîne de requête de `GET /foreign-watch-runs`. */
export const m2ForeignWatchRunListQuerySchema = pageRequestQuerySchema
  .extend({ authorityId: uuidSchema.optional(), since: isoInstantSchema.optional() })
  .strict();

/** Chaîne de requête de `GET /foreign-watch/inbox`. */
export const m2ForeignWatchInboxQuerySchema = z
  .object({ authority: m2AuthorityCodeSchema.optional(), since: isoInstantSchema.optional() })
  .strict();

/** Élément de veille à trier. */
export const m2ForeignWatchItemSchema = z
  .object({
    id: uuidSchema,
    watchRunId: uuidSchema,
    authorityCode: m2AuthorityCodeSchema,
    title: z.string(),
    sourceUrl: z.string().nullable(),
    publishedAt: isoInstantSchema.nullable(),
    matchedSubstanceIds: z.array(uuidSchema),
  })
  .strict();

// ───────────────────────────── Mesures étrangères ─────────────────────────────

/** Corps de `POST /foreign-actions` (heure 0 = `awarenessAt` ; échéance 72 h créée). */
export const m2ForeignActionCreateBodySchema = z
  .object({
    authorityId: uuidSchema,
    part: e.m2ForeignPartSchema,
    actionType: e.m2ForeignActionTypeSchema,
    actionDate: isoDateSchema.optional(),
    title,
    sourceUrl: z.string().url().optional(),
    foreignProductName: title.optional(),
    foreignHolder: title.optional(),
    country: countryCodeSchema,
    substanceId: uuidSchema,
    awarenessAt: isoInstantSchema,
    awarenessSource: e.m2AwarenessSourceSchema,
    watchRunId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /foreign-actions/:id/triage` (hors portée : motif de la liste fermée + contre-signature). */
export const m2ForeignActionTriageBodySchema = z
  .object({
    applicability: e.m2ApplicabilitySchema.exclude(['pending']),
    outOfScopeReason: e.m2OutOfScopeReasonSchema.optional(),
    rationale: text.optional(),
    affectedPresentationIds: z.array(uuidSchema),
    /** Contre-signature PSQ d'un « hors portée ». */
    esign: esignProofSchema.optional(),
  })
  .strict()
  .refine(
    (b) =>
      b.applicability !== 'out_of_scope' ||
      (b.outOfScopeReason !== undefined && b.rationale !== undefined && b.esign !== undefined),
    {
      message: 'hors portée : motif, justification et contre-signature PSQ',
      path: ['applicability'],
    },
  );

/** Corps de `POST /foreign-actions/:id/qhp-assessment` (PSQ). */
export const m2ForeignActionQhpAssessmentBodySchema = z
  .object({
    seriousRisk: z.boolean(),
    safetyRelated: z.boolean(),
    gmpOrQuality: z.boolean(),
    isSignificantChange: z.boolean(),
    assessment: text,
  })
  .strict();

/** Corps de `POST /foreign-actions/:id/notice`. */
export const m2ForeignActionNoticeBodySchema = z
  .object({
    canadianActions: text.optional(),
    followUpDecisionPending: z.boolean(),
    combineWithSigChange: z.boolean(),
  })
  .strict();

/** Corps de `POST /foreign-actions/:id/submit`. */
export const m2ForeignActionSubmitBodySchema = z
  .object({
    channel: e.m2ForeignChannelSchema,
    emailEvidenceAttachmentId: uuidSchema.optional(),
    /** Obligatoire si `submittedAt` > `awarenessAt` + 72 h. */
    lateJustification: text.optional(),
  })
  .strict()
  .refine(
    (b) => b.channel !== 'email_fallback_then_esg' || b.emailEvidenceAttachmentId !== undefined,
    { message: 'preuve du courriel de secours attendue', path: ['emailEvidenceAttachmentId'] },
  );

/** Corps de `POST /foreign-actions/:id/follow-up`. */
export const m2ForeignActionFollowUpBodySchema = z
  .object({ documentVersionId: uuidSchema })
  .strict();

/** Vue `ForeignAction`. */
export const m2ForeignActionSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    authorityId: uuidSchema,
    part: e.m2ForeignPartSchema,
    actionType: e.m2ForeignActionTypeSchema,
    actionDate: isoDateSchema.nullable(),
    title: z.string(),
    sourceUrl: z.string().nullable(),
    foreignProductName: z.string().nullable(),
    foreignHolder: z.string().nullable(),
    country: countryCodeSchema,
    substanceId: uuidSchema,
    affectedPresentationIds: z.array(uuidSchema),
    awarenessAt: isoInstantSchema,
    awarenessSource: e.m2AwarenessSourceSchema,
    /** Échéance 72 h (`M2_HC_FOREIGN_ACTION_72H`). */
    dueAt: isoInstantSchema,
    watchRunId: uuidSchema.nullable(),
    applicability: e.m2ApplicabilitySchema,
    outOfScopeReason: e.m2OutOfScopeReasonSchema.nullable(),
    outOfScopeRationale: z.string().nullable(),
    qhpUserId: uuidSchema.nullable(),
    qhpAssessment: z.string().nullable(),
    seriousRisk: z.boolean().nullable(),
    safetyRelated: z.boolean().nullable(),
    gmpOrQuality: z.boolean(),
    canadianActions: z.string().nullable(),
    followUpDecisionPending: z.boolean(),
    combinedWithSigChange: z.boolean(),
    combinedWithC01A013: z.boolean(),
    noticeDocumentId: uuidSchema.nullable(),
    channel: e.m2ForeignChannelSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    submittedAt: isoInstantSchema.nullable(),
    lateJustification: z.string().nullable(),
    deadlineId: uuidSchema.nullable(),
    relatedSignalId: uuidSchema.nullable(),
    status: e.m2ForeignStatusSchema,
    ...audit,
  })
  .strict();

// ───────────────────────────── Avis de changement important ─────────────────────────────

/** Corps de `POST /significant-change-notices`. */
export const m2NoticeCreateBodySchema = z
  .object({
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).default([]),
    origin: e.m2NoticeOriginSchema,
    refs: z
      .object({
        reportId: uuidSchema.optional(),
        signalId: uuidSchema.optional(),
        foreignActionId: uuidSchema.optional(),
      })
      .strict(),
    conclusionAt: isoInstantSchema,
    description: text,
    basis: text,
    clinicalImpact: text.optional(),
    plannedActions: z
      .array(z.object({ action: title, dueDate: isoDateSchema.optional() }).strict())
      .default([]),
  })
  .strict();

/** Chaîne de requête de `GET /significant-change-notices`. */
export const m2NoticeListQuerySchema = pageRequestQuerySchema
  .extend({ status: e.m2NoticeStatusSchema.optional(), substanceId: uuidSchema.optional() })
  .strict();

/** Vue `Notice`. */
export const m2NoticeSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    origin: e.m2NoticeOriginSchema,
    reportId: uuidSchema.nullable(),
    signalId: uuidSchema.nullable(),
    foreignActionId: uuidSchema.nullable(),
    conclusionAt: isoInstantSchema,
    description: z.string(),
    basis: z.string(),
    clinicalImpact: z.string().nullable(),
    plannedActions: z.array(
      z.object({ action: z.string(), dueDate: isoDateSchema.optional() }).strict(),
    ),
    documentId: uuidSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    status: e.m2NoticeStatusSchema,
    deadlineId: uuidSchema.nullable(),
    ...audit,
  })
  .strict();

/** Corps de `POST /significant-change-notices/:id/submit`. */
export const m2NoticeSubmitBodySchema = z.object({}).strict();

// ───────────────────────────── PGR ─────────────────────────────

/** Chaîne de requête de `GET /rmps`. */
export const m2RmpListQuerySchema = pageRequestQuerySchema
  .extend({ status: e.m2RmpStatusSchema.optional(), substanceId: uuidSchema.optional() })
  .strict();

/** Corps de `POST /rmps`. */
export const m2RmpCreateBodySchema = z
  .object({
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).min(1),
    type: e.m2RmpTypeSchema,
    basis: e.m2RmpBasisSchema,
    versionLabel: z.string().trim().min(1).max(32),
    previousVersionId: uuidSchema.optional(),
    referenceRmpAttachmentId: uuidSchema.optional(),
    collaborators: z
      .array(z.object({ partnerId: uuidSchema, responsibilities: text }).strict())
      .default([]),
    proposedTcNoticeAt: isoDateSchema.optional(),
    tcLetterDate: isoDateSchema.optional(),
  })
  .strict();

/** Vue `Rmp`. */
export const m2RmpSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    type: e.m2RmpTypeSchema,
    basis: e.m2RmpBasisSchema,
    versionLabel: z.string(),
    previousVersionId: uuidSchema.nullable(),
    status: e.m2RmpStatusSchema,
    referenceRmpAttachmentId: uuidSchema.nullable(),
    bodyDocumentId: uuidSchema.nullable(),
    csaDocumentId: uuidSchema.nullable(),
    summaryFrDocumentId: uuidSchema.nullable(),
    summaryEnDocumentId: uuidSchema.nullable(),
    noteToReviewerDocumentId: uuidSchema.nullable(),
    collaborators: z.array(
      z.object({ partnerId: uuidSchema, responsibilities: z.string() }).strict(),
    ),
    proposedTcNoticeAt: isoDateSchema.nullable(),
    tcLetterDate: isoDateSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    acceptedAt: isoDateSchema.nullable(),
    nextAnnualUpdateDue: isoDateSchema.nullable(),
    ...audit,
  })
  .strict();

/** Documents d'un PGR (§3.6 étape 2 ; gabarits `TPL-M2-RMP-*` et `TPL-M2-CSO-TRMP`). */
export const M2_RMP_DOCUMENT_KINDS = [
  'body',
  'csa',
  'summary_fr',
  'summary_en',
  'note_to_reviewer',
] as const;

/** Corps de `POST /rmps/:id/documents`. */
export const m2RmpDocumentBodySchema = z
  .object({ kind: z.enum(M2_RMP_DOCUMENT_KINDS), language: localeSchema.default('fr') })
  .strict();

/** Corps de `POST /rmps/:id/transition` (vers `approved_internal` : e-sign `approved`). */
export const m2RmpTransitionBodySchema = m2TransitionBodySchema(e.m2RmpStatusSchema);

/** Corps de `POST /rmps/:id/concerns`. */
export const m2SafetyConcernBodySchema = z
  .object({
    category: e.m2ConcernCategorySchema,
    term: title,
    meddraPtCode: meddraCodeSchema.optional(),
    description: text.optional(),
    signalId: uuidSchema.optional(),
  })
  .strict();

/** Vue `SafetyConcern`. */
export const m2SafetyConcernSchema = z
  .object({
    id: uuidSchema,
    rmpId: uuidSchema,
    category: e.m2ConcernCategorySchema,
    term: z.string(),
    meddraPtCode: meddraCodeSchema.nullable(),
    description: z.string().nullable(),
    signalId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /rmps/:id/commitments`. */
export const m2CommitmentCreateBodySchema = z
  .object({
    kind: e.m2CommitmentKindSchema,
    description: text,
    ruleCode: m2RuleCodeSchema.optional(),
    dueAt: isoDateSchema.optional(),
    ownerId: uuidSchema,
    delegatedPartnerId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `PATCH /commitments/:id`. */
export const m2CommitmentPatchBodySchema = z
  .object({ status: e.m2CommitmentStatusSchema, evidenceDocumentId: uuidSchema.optional() })
  .strict()
  .refine((b) => b.status !== 'completed' || b.evidenceDocumentId !== undefined, {
    message: 'preuve obligatoire pour un engagement terminé',
    path: ['evidenceDocumentId'],
  });

/** Vue `RmpCommitment`. */
export const m2RmpCommitmentSchema = z
  .object({
    id: uuidSchema,
    rmpId: uuidSchema,
    kind: e.m2CommitmentKindSchema,
    description: z.string(),
    ruleCode: m2RuleCodeSchema.nullable(),
    dueAt: isoDateSchema.nullable(),
    status: e.m2CommitmentStatusSchema,
    ownerId: uuidSchema,
    delegatedPartnerId: uuidSchema.nullable(),
    evidenceDocumentId: uuidSchema.nullable(),
    completedAt: isoInstantSchema.nullable(),
  })
  .strict();

// ───────────────────────────── Communications sur les risques ─────────────────────────────

/** Chaîne de requête de `GET /risk-communications`. */
export const m2RiskCommListQuerySchema = pageRequestQuerySchema
  .extend({ status: e.m2RiskCommStatusSchema.optional(), substanceId: uuidSchema.optional() })
  .strict();

/** Corps de `POST /risk-communications`. */
export const m2RiskCommCreateBodySchema = z
  .object({
    type: e.m2RiskCommTypeSchema,
    priority: e.m2RiskCommPrioritySchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).default([]),
    agreedWithHcAt: isoInstantSchema,
    signalId: uuidSchema.optional(),
    foreignActionId: uuidSchema.optional(),
    rmpId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /risk-communications/:id/transition`. */
export const m2RiskCommTransitionBodySchema = m2TransitionBodySchema(e.m2RiskCommStatusSchema);

/** Corps de `PATCH /risk-communications/:id` (versions finales FR et EN, plans). */
export const m2RiskCommPatchBodySchema = z
  .object({
    finalFrVersionId: uuidSchema.optional(),
    finalEnVersionId: uuidSchema.optional(),
    distributionPlan: z
      .object({
        groups: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1),
        methods: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1),
      })
      .strict()
      .optional(),
    effectivenessPlan: text.optional(),
  })
  .strict();

/** Corps de `POST /risk-communications/:id/draft` (brouillon `TPL-M2-HPRC`, filigrane ÉBAUCHE). */
export const m2RiskCommDraftBodySchema = z
  .object({ language: localeSchema.default('fr') })
  .strict();

/** Corps de `POST /risk-communications/:id/distribution-report`. */
export const m2DistributionReportBodySchema = z
  .object({
    groups: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1),
    methods: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1),
    recipientsReached: count,
    sentAt: isoInstantSchema,
  })
  .strict();

/** Vue `RiskCommunication`. */
export const m2RiskCommunicationSchema = z
  .object({
    id: uuidSchema,
    number: m2NumberSchema,
    type: e.m2RiskCommTypeSchema,
    priority: e.m2RiskCommPrioritySchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema),
    signalId: uuidSchema.nullable(),
    foreignActionId: uuidSchema.nullable(),
    rmpId: uuidSchema.nullable(),
    agreedWithHcAt: isoInstantSchema,
    status: e.m2RiskCommStatusSchema,
    draftDocumentId: uuidSchema.nullable(),
    finalFrVersionId: uuidSchema.nullable(),
    finalEnVersionId: uuidSchema.nullable(),
    hcApprovedAt: isoInstantSchema.nullable(),
    translationVerifiedAt: isoInstantSchema.nullable(),
    disseminatedAt: isoInstantSchema.nullable(),
    recipientsReached: count.nullable(),
    distributionReportSentAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

// ───────────────────────────── Tableau de bord, indicateurs, inspection ─────────────────────────────

/** Réponse de `GET /dashboard` : compteurs et échéances ouvertes. */
export const m2DashboardSchema = z
  .object({
    asOf: isoInstantSchema,
    counters: z
      .object({
        reportsOpen: count,
        hcRequestsOpen: count,
        signalsOpen: count,
        foreignActionsOpen: count,
        noticesOpen: count,
        rmpCommitmentsOverdue: count,
        riskCommunicationsOpen: count,
        deadlinesMissed: count,
      })
      .strict(),
    upcomingDeadlines: z.array(deadlineViewSchema),
    /**
     * Dossiers ouverts (§9 écran 1) : état, échéance la plus proche (compte à rebours), responsable
     * et prochaine action (clé i18n `m2.next_actions.*`).
     */
    dossiers: z.array(
      z
        .object({
          kind: z.enum([
            'report',
            'hc_request',
            'signal',
            'foreign_action',
            'notice',
            'rmp',
            'risk_communication',
          ]),
          id: uuidSchema,
          number: m2NumberSchema,
          title: z.string(),
          status: z.string().regex(/^[a-z][a-z0-9_]*$/),
          dueAt: isoInstantSchema.nullable(),
          rule: m2RuleCodeSchema.nullable(),
          /** Règle en heures : compte à rebours à la minute. */
          hourly: z.boolean(),
          ownerRole: z.string().regex(/^[a-z][a-z0-9_]*$/),
          nextAction: z.string().regex(/^[a-z][a-z0-9_]*$/),
        })
        .strict(),
    ),
  })
  .strict();

/** Chaîne de requête de `GET /kpis`. */
export const m2KpiQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, substanceId: uuidSchema.optional() })
  .strict();

/** Indicateur (§9) : numérateur et dénominateur, jamais de PII. */
export const m2KpiSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]*$/),
    numerator: count,
    denominator: count,
    rate: z.number().min(0).max(1).nullable(),
  })
  .strict();

/** Réponse de `GET /kpis`. */
export const m2KpiResponseSchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, kpis: z.array(m2KpiSchema) })
  .strict();

/** Corps de `POST /inspection-packages`. */
export const m2InspectionPackageBodySchema = z
  .object({ substanceId: uuidSchema.optional(), from: isoDateSchema, to: isoDateSchema })
  .strict();

/** Paramètre `:job` de `POST /jobs/:job/run`. */
export const m2JobParamsSchema = z.object({ job: e.m2JobSchema }).strict();

/** Bilan d'une tâche de fond (compteurs nommés, jamais de PII). */
export const m2JobRunResultSchema = z
  .object({
    job: e.m2JobSchema,
    ranAt: isoInstantSchema,
    counts: z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), count),
  })
  .strict();

/** Vue `GET /inspection-packages/:id` (index et paquet). */
export const m2InspectionPackageSchema = z
  .object({
    jobId: uuidSchema,
    status: z.enum(['completed', 'index_only']),
    from: isoDateSchema,
    to: isoDateSchema,
    substanceId: uuidSchema.nullable(),
    generatedAt: isoInstantSchema,
    indexDocumentId: uuidSchema,
    /** ZIP PDF/A (service d'export de M0) ; absent si le service n'est pas monté. */
    packageFileId: uuidSchema.nullable(),
    packageSha256: sha256HexSchema.nullable(),
    items: z.array(
      z
        .object({
          kind: z.string().regex(/^[a-z][a-z0-9_]*$/),
          number: z.string(),
          status: z.string(),
          at: isoInstantSchema,
          documentVersionId: uuidSchema.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** Réponse `202` de `POST /inspection-packages` (ZIP PDF/A + index produit par un travail). */
export const m2JobAcceptedSchema = z.object({ jobId: uuidSchema }).strict();
