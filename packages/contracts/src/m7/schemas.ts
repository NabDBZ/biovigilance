/**
 * DTO de l'API REST de M7 (`/api/v1/m7/...`, `M7_qualite_validation.md` §7) : corps d'entrée,
 * chaînes de requête et vues, en schémas Zod stricts.
 *
 * **PII** : M7 ne stocke aucune donnée de patient (§5). Sont marqués `pii()` (chiffrés, masqués
 * par défaut en sortie) : les textes libres d'un incident de confidentialité (renseignements
 * visés, circonstances, évaluation, mesures : ils peuvent décrire des personnes malgré le
 * masquage demandé au §3.4) et les noms et titres des inspecteurs (renseignements
 * professionnels). Le tableau de bord GVP est agrégé, sans PII, avec un `asOf` reproductible.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  semverSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { submissionAuthoritySchema, submissionChannelSchema } from '../enums.js';
import { esignProofSchema } from '../esign.js';
import { maskedValueSchema, pii } from '../pii.js';
import * as e from './enums.js';

const text = z.string().trim().min(1).max(10_000);
const label = z.string().trim().min(1).max(500);
const count = z.number().int().nonnegative();
const audit = { createdAt: isoInstantSchema, updatedAt: isoInstantSchema };
/** Empreinte git (SHA-1 ou SHA-256). */
export const gitHashSchema = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/);
/** Code d'exigence `REQ-M<n>-NNN`, ou `REQ-IA-NNN` (fonction transverse IA-01, lot L8). */
export const reqCodeSchema = z.string().regex(/^REQ-(?:M[0-8]|IA)-\d{3}$/);
/** Code d'URS métier `URS-NNN`. */
export const ursCodeSchema = z.string().regex(/^URS-\d{3}$/);
/** Numéro lisible M7 (`BIO-CR-2027-0001`, `BIO-DEV-…`, `BIO-CAPA-…`, `BIO-EFVP-…`, `BIO-INC-RP-…`). */
export const m7NumberSchema = z.string().regex(/^BIO-(?:CR|DEV|CAPA|EFVP|INC-RP)-\d{4}-\d{3,6}$/);
/** Code de PNF (ex. `PNF-PV-001`). */
export const sopCodeSchema = z.string().regex(/^PNF-[A-Z]{2,4}-\d{3}$/);
/** Catégorie GUI-0063 (code). */
const gui0063Category = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
/** Module de BioVigil. */
const moduleRef = z.enum(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
/** Module d'une exigence du registre : modules M0 à M8 et fonction transverse `ia` (IA-01). */
const reqModuleRef = z.enum(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'ia']);

/** Texte PII en entrée. */
const piiIn = (max: number, note: string) => pii(z.string().trim().min(1).max(max), note);
/** Texte PII en sortie : en clair (démasquage audité) ou masqué. */
const piiOut = (max: number, note: string) =>
  pii(z.union([z.string().max(max), maskedValueSchema]), note);

/** Paramètre `:id`. */
export const m7IdParamsSchema = z.object({ id: uuidSchema }).strict();
/** Paramètre `:channel` d'un connecteur. */
export const m7ChannelParamsSchema = z.object({ channel: submissionChannelSchema }).strict();
/** Paramètres d'une action sur un changement. */
export const m7ChangeActionParamsSchema = z
  .object({ id: uuidSchema, action: e.m7ChangeActionSchema })
  .strict();
/** Paramètres d'une action sur un incident de confidentialité. */
export const m7IncidentActionParamsSchema = z
  .object({ id: uuidSchema, action: z.enum(['assess', 'notify', 'close']) })
  .strict();
/** Corps d'une signature seule. */
export const m7EsignBodySchema = z.object({ esign: esignProofSchema }).strict();
/** Corps de `POST /releases/{id}/vsr/sign` : preuve `approved` et version du VSR signée. */
export const m7VsrSignBodySchema = z
  .object({ esign: esignProofSchema, vsrVersionId: uuidSchema })
  .strict();

// ───────────────────────────── Inventaire et risques ─────────────────────────────

/** Corps de `POST /systems` (et `PATCH`, champs facultatifs). */
export const m7SystemBodySchema = z
  .object({
    name: label,
    supplierId: uuidSchema.optional(),
    gampCategory: e.m7GampCategorySchema,
    gxpImpact: z.boolean(),
    /** `true` déclenche une EFVP (Loi 25 art. 3.3). */
    personalInfo: z.boolean(),
    hostingRegion: label.optional(),
    descriptionDocId: uuidSchema.optional(),
    ownerProcessId: uuidSchema,
    ownerSystemId: uuidSchema,
  })
  .strict();

/** Vue d'un élément d'inventaire (Annex 11 §4.3). */
export const m7SystemSchema = m7SystemBodySchema
  .extend({
    id: uuidSchema,
    supplierId: uuidSchema.nullable(),
    hostingRegion: z.string().nullable(),
    descriptionDocId: uuidSchema.nullable(),
    validationStatus: e.m7SystemValidationStatusSchema,
    lastPeriodicReviewAt: isoInstantSchema.nullable(),
    nextPeriodicReviewAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

/** Corps d'une évaluation de risque. */
export const m7RiskAssessmentBodySchema = z
  .object({
    functionRef: z.string().regex(/^M[0-8]\.[a-z][a-z0-9_]*$/),
    hazard: text,
    severity: z.number().int().min(1).max(5),
    probability: z.number().int().min(1).max(5),
    detectability: z.number().int().min(1).max(5),
    riskClass: e.m7RiskClassSchema,
    controls: text,
    reqCodes: z.array(reqCodeSchema),
    documentVersionId: uuidSchema.optional(),
  })
  .strict();

/** Vue d'une évaluation de risque. */
export const m7RiskAssessmentSchema = m7RiskAssessmentBodySchema
  .extend({ id: uuidSchema, systemId: uuidSchema, documentVersionId: uuidSchema.nullable() })
  .strict();

// ───────────────────────────── Exigences, tests, versions (compte CI) ─────────────────────────────

/** Corps de `POST /requirements/sync` (compte CI). */
export const m7RequirementsSyncBodySchema = z
  .object({
    specFiles: z
      .array(
        z
          .object({
            path: z.string().regex(/^docs\/specs\/[A-Za-z0-9_./-]+\.md$/),
            gitBlob: gitHashSchema,
            content: z.string().max(2_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();

/** Réponse de `POST /requirements/sync`. */
export const m7RequirementsSyncResultSchema = z
  .object({
    added: z.array(reqCodeSchema),
    changed: z.array(reqCodeSchema),
    withdrawn: z.array(reqCodeSchema),
  })
  .strict();

/** Chaîne de requête de `GET /requirements`. */
export const m7RequirementListQuerySchema = pageRequestQuerySchema
  .extend({
    module: reqModuleRef.optional(),
    status: e.m7ReqStatusSchema.optional(),
    coverage: z.enum(['covered', 'failing', 'uncovered']).optional(),
  })
  .strict();

/** Vue d'une exigence (registre généré depuis les specs). */
export const m7RequirementSchema = z
  .object({
    code: reqCodeSchema,
    module: reqModuleRef,
    text: z.string(),
    basis: z.string(),
    timing: z.string().nullable(),
    sourceUrl: z.string(),
    status: e.m7ReqStatusSchema,
    specPath: z.string(),
    specGitBlob: gitHashSchema,
    riskClass: e.m7RiskClassSchema.nullable(),
    coverage: z.enum(['covered', 'failing', 'uncovered']),
    firstSeenAt: isoInstantSchema,
    lastChangedAt: isoInstantSchema,
    withdrawnAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Corps de `POST /tests/sync` (compte CI). */
export const m7TestsSyncBodySchema = z
  .object({
    commitSha: gitHashSchema,
    testCases: z
      .array(
        z
          .object({
            key: z.string().min(1).max(500),
            type: e.m7TestTypeSchema,
            filePath: z.string().min(1).max(500),
            title: z.string().min(1).max(1000),
            reqCodes: z.array(reqCodeSchema),
          })
          .strict(),
      )
      .max(20_000),
    junitReports: z
      .array(z.object({ fileId: uuidSchema, environment: e.m7EnvironmentSchema }).strict())
      .max(100),
  })
  .strict();

/** Réponse de `POST /tests/sync`. */
export const m7TestsSyncResultSchema = z.object({ testCases: count, executions: count }).strict();

/** Corps de `POST /releases` (compte CI). */
export const m7ReleaseCreateBodySchema = z
  .object({
    version: semverSchema,
    commitSha: gitHashSchema,
    imageDigests: z.record(
      z.string().regex(/^[a-z][a-z0-9-]*$/),
      z.string().regex(/^sha256:[0-9a-f]{64}$/),
    ),
  })
  .strict();

/** Vue `M7Release`. */
export const m7ReleaseSchema = z
  .object({
    id: uuidSchema,
    version: semverSchema,
    commitSha: gitHashSchema,
    imageDigests: z.record(z.string(), z.string()),
    validationPlanVersionId: uuidSchema.nullable(),
    vsrVersionId: uuidSchema.nullable(),
    matrixSnapshotId: uuidSchema.nullable(),
    status: e.m7ReleaseStatusSchema,
    deployedValidationAt: isoInstantSchema.nullable(),
    releasedAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

/** Instantané de la matrice de traçabilité. */
export const m7TraceabilitySnapshotSchema = z
  .object({
    id: uuidSchema,
    releaseId: uuidSchema,
    generatedAt: isoInstantSchema,
    jsonRef: z.string(),
    csvRef: z.string(),
    documentVersionId: uuidSchema.nullable(),
    sha256: sha256HexSchema,
    stats: z
      .object({
        reqTotal: count,
        covered: count,
        failing: count,
        uncovered: count,
        toConfirm: count,
      })
      .strict(),
  })
  .strict();

/** Réponse de `GET /releases/:id/gate` (barrières `M7_RELEASE_GATE`, `M7_EFVP_BEFORE_GO_LIVE`). */
export const m7ReleaseGateSchema = z
  .object({
    releaseId: uuidSchema,
    allowed: z.boolean(),
    reasons: z.array(
      z.enum(['vsr_not_approved', 'efvp_not_approved', 'uncovered_requirements', 'failing_tests']),
    ),
  })
  .strict();

/** Corps de `POST /connectors/:channel/qualify`. */
export const m7ConnectorQualifyBodySchema = z
  .object({
    authority: submissionAuthoritySchema,
    environment: e.m7EnvironmentSchema,
    oqExecutionIds: z.array(uuidSchema).min(1),
    esign: esignProofSchema,
  })
  .strict();

/** Qualification d'un connecteur. */
export const m7ConnectorQualificationSchema = z
  .object({
    validationRecordId: uuidSchema,
    channel: submissionChannelSchema,
    authority: submissionAuthoritySchema,
    environment: e.m7EnvironmentSchema,
    qualifiedAt: isoInstantSchema,
  })
  .strict();

/** Exécution d'un test manuel (OQ/PQ). */
export const m7ManualExecutionBodySchema = z
  .object({
    testCaseId: uuidSchema,
    releaseId: uuidSchema,
    environment: e.m7EnvironmentSchema,
    result: e.m7TestResultSchema,
    evidenceFileIds: z.array(uuidSchema).default([]),
    comment: text.optional(),
  })
  .strict();

/** Vue `M7TestExecution`. */
export const m7TestExecutionSchema = z
  .object({
    id: uuidSchema,
    testCaseId: uuidSchema,
    releaseId: uuidSchema,
    environment: e.m7EnvironmentSchema,
    result: e.m7TestResultSchema,
    executedAt: isoInstantSchema,
    executedById: uuidSchema.nullable(),
    ciRunUrl: z.string().nullable(),
    commitSha: gitHashSchema,
    evidenceRefs: z.array(z.string()),
    reviewedById: uuidSchema.nullable(),
    deviationId: uuidSchema.nullable(),
  })
  .strict();

// ───────────────────────────── Changements, déviations, CAPA ─────────────────────────────

/** Corps de `POST /changes`. */
export const m7ChangeCreateBodySchema = z
  .object({
    title: label,
    description: text,
    reason: text,
    category: e.m7ChangeCategorySchema,
    linkedPrUrls: z.array(z.string().url()).default([]),
    targetReleaseId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `PATCH /changes/:id` (analyse d'impact). */
export const m7ChangePatchBodySchema = z
  .object({
    title: label.optional(),
    description: text.optional(),
    gxpImpact: z.boolean().optional(),
    impactedReqCodes: z.array(reqCodeSchema).optional(),
    revalidationScope: text.optional(),
    privacyImpact: z.boolean().optional(),
    targetReleaseId: uuidSchema.optional(),
  })
  .strict();

/** Corps d'une action sur un changement (`approve` : e-sign `approved`). */
export const m7ChangeActionBodySchema = z
  .object({ reason: reasonSchema.optional(), esign: esignProofSchema.optional() })
  .strict();

/** Vue `M7ChangeRequest`. */
export const m7ChangeSchema = z
  .object({
    id: uuidSchema,
    number: m7NumberSchema,
    title: z.string(),
    description: z.string(),
    reason: z.string(),
    category: e.m7ChangeCategorySchema,
    status: e.m7ChangeStatusSchema,
    gxpImpact: z.boolean(),
    impactedReqCodes: z.array(reqCodeSchema),
    revalidationScope: z.string().nullable(),
    privacyImpact: z.boolean(),
    linkedPrUrls: z.array(z.string()),
    targetReleaseId: uuidSchema.nullable(),
    requestedById: uuidSchema,
    approvedSignatureIds: z.array(uuidSchema),
    implementedAt: isoInstantSchema.nullable(),
    closedAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

/** Corps de `POST /changes/:id/impact` : chemins modifiés par les PR liées (analyse d'impact, §3.2). */
export const m7ChangeImpactBodySchema = z
  .object({ changedPaths: z.array(z.string().trim().min(1).max(500)).min(1).max(2000) })
  .strict();

/** Résultat de l'analyse d'impact : REQ touchés et tests de régression proposés (REQ-M7-015). */
export const m7ChangeImpactSchema = z
  .object({
    changeId: uuidSchema,
    modules: z.array(z.string().regex(/^(?:m[0-8]|ia)$/)),
    impactedReqCodes: z.array(reqCodeSchema),
    regressionTests: z.array(
      z
        .object({ key: z.string(), filePath: z.string(), reqCodes: z.array(reqCodeSchema) })
        .strict(),
    ),
    ruleCodes: z.array(z.string()),
  })
  .strict();

/** Corps de `POST /deviations` (aucune PII de patient dans la description). */
export const m7DeviationCreateBodySchema = z
  .object({
    planned: z.boolean(),
    source: e.m7DeviationSourceSchema,
    description: text,
    entityRef: z
      .string()
      .regex(/^[a-z][a-z0-9_]*:[0-9a-f-]{36}$/)
      .optional(),
    detectedAt: isoInstantSchema,
    ownerId: uuidSchema,
  })
  .strict();

/** Corps de `PATCH /deviations/:id` (enquête, clôture motivée). */
export const m7DeviationPatchBodySchema = z
  .object({
    rootCause: text.optional(),
    systemic: z.boolean().optional(),
    impactAssessment: text.optional(),
    status: e.m7DeviationStatusSchema.optional(),
    reason: reasonSchema.optional(),
    esign: esignProofSchema.optional(),
  })
  .strict();

/** Vue `M7Deviation`. */
export const m7DeviationSchema = z
  .object({
    id: uuidSchema,
    number: m7NumberSchema,
    planned: z.boolean(),
    source: e.m7DeviationSourceSchema,
    description: z.string(),
    entityRef: z.string().nullable(),
    detectedAt: isoInstantSchema,
    rootCause: z.string().nullable(),
    systemic: z.boolean().nullable(),
    impactAssessment: z.string().nullable(),
    status: e.m7DeviationStatusSchema,
    approvedBeforeAt: isoInstantSchema.nullable(),
    appliedAt: isoInstantSchema.nullable(),
    ownerId: uuidSchema,
    closedAt: isoInstantSchema.nullable(),
    ...audit,
  })
  .strict();

/** Paramètres d'une action sur une déviation planifiée (REQ-M7-027). */
export const m7DeviationActionParamsSchema = z
  .object({ id: uuidSchema, action: z.enum(['approve', 'apply']) })
  .strict();

/** Corps d'une action sur une déviation planifiée (`approve` : e-sign `approved` de l'AQ). */
export const m7DeviationActionBodySchema = z
  .object({ reason: reasonSchema.optional(), esign: esignProofSchema.optional() })
  .strict();

/** Décisions signées d'une déviation (`approve_planned` : approbation préalable, REQ-M7-027). */
export const M7_DEVIATION_SIGN_DECISIONS = [
  'capa_required',
  'closed_no_capa',
  'closed',
  'approve_planned',
] as const;
/** Décision signée d'une déviation. */
export type M7DeviationSignDecision = (typeof M7_DEVIATION_SIGN_DECISIONS)[number];

/**
 * Corps de `POST /deviations/{id}/sign-challenge` (DC-M0-ESIGN : M7 calcule l'instantané côté
 * serveur). L'enquête proposée (`rootCause`, `systemic`, `impactAssessment`) et la justification
 * (`reason`, exigée pour `closed_no_capa`) doivent être reprises à l'identique dans le
 * `PATCH /deviations/{id}` qui consomme la signature.
 */
export const m7DeviationSignChallengeBodySchema = z
  .object({
    decision: z.enum(M7_DEVIATION_SIGN_DECISIONS),
    rootCause: text.optional(),
    systemic: z.boolean().optional(),
    impactAssessment: text.optional(),
    reason: reasonSchema.optional(),
  })
  .strict();

/** Corps de `POST /capas/{id}/sign-challenge` : approbation du plan ou clôture (efficace). */
export const m7CapaSignChallengeBodySchema = z
  .object({ decision: z.enum(['in_progress', 'closed']) })
  .strict();

/** Corps de `POST /capas`. */
export const m7CapaCreateBodySchema = z
  .object({
    sourceType: e.m7CapaSourceTypeSchema,
    sourceId: uuidSchema,
    gvpRiskLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    actionType: z.enum(['corrective', 'preventive']),
    description: text,
    ownerId: uuidSchema,
    dueAt: isoInstantSchema,
    effectivenessCriteria: text,
  })
  .strict();

/** Corps de `PATCH /capas/:id`. */
export const m7CapaPatchBodySchema = z
  .object({
    status: e.m7CapaStatusSchema.optional(),
    implementedAt: isoInstantSchema.optional(),
    effectivenessCheckedAt: isoInstantSchema.optional(),
    effective: z.boolean().optional(),
    reason: reasonSchema.optional(),
    esign: esignProofSchema.optional(),
  })
  .strict();

/** Vue `M7Capa`. */
export const m7CapaSchema = m7CapaCreateBodySchema
  .extend({
    id: uuidSchema,
    number: m7NumberSchema,
    gvpRiskLevel: z.number().int().min(1).max(3).nullable(),
    implementedAt: isoInstantSchema.nullable(),
    effectivenessCheckedAt: isoInstantSchema.nullable(),
    effective: z.boolean().nullable(),
    status: e.m7CapaStatusSchema,
    ...audit,
  })
  .strict();

// ───────────────────────────── PNF et formation ─────────────────────────────

/** Corps de `POST /sops`. */
export const m7SopBodySchema = z
  .object({
    code: sopCodeSchema,
    family: e.m7SopFamilySchema,
    titleFr: label,
    titleEn: label,
    documentId: uuidSchema,
    reviewIntervalMonths: z.number().int().min(1).max(60).default(24),
    ownerId: uuidSchema,
    platformFeatures: z.array(z.string().regex(/^[a-z0-9_.:/-]+$/)).default([]),
    regulatoryRefs: z.array(reqCodeSchema).default([]),
  })
  .strict();

/** Vue `M7Sop`. */
export const m7SopSchema = m7SopBodySchema
  .extend({
    id: uuidSchema,
    /** Entrée du catalogue (§10.2) pas encore rédigée : aucun document ni responsable. */
    documentId: uuidSchema.nullable(),
    ownerId: uuidSchema.nullable(),
    currentVersionId: uuidSchema.nullable(),
    effectiveDate: isoDateSchema.nullable(),
    nextReviewAt: isoDateSchema.nullable(),
    status: e.m7SopStatusSchema,
  })
  .strict();

/** Résultat de `POST /sops/catalogue` : entrées créées (idempotent) et total. */
export const m7SopCatalogueLoadSchema = z
  .object({ created: z.array(sopCodeSchema), total: z.number().int().nonnegative() })
  .strict();

/** Corps de `POST /sops/:id/effective` (version signée et date d'effet). */
export const m7SopEffectiveBodySchema = z
  .object({ versionId: uuidSchema, effectiveDate: isoDateSchema })
  .strict();

/** Ligne de la matrice de formation (rôle × PNF). */
export const m7TrainingRequirementSchema = z
  .object({
    sopId: uuidSchema,
    role: z.string().regex(/^[a-z][a-z0-9_]*$/),
    mandatory: z.boolean().default(true),
    /** Permission bloquée tant que la formation n'est pas faite (flag `m7.training.block_function`). */
    blocksFunction: z
      .string()
      .regex(/^(core|m[1-8])\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/)
      .optional(),
  })
  .strict();

/** Corps et réponse de `GET/PUT /training/matrix`. */
export const m7TrainingMatrixSchema = z
  .object({ requirements: z.array(m7TrainingRequirementSchema) })
  .strict();

/** Vue d'une attribution de formation. */
export const m7TrainingAssignmentSchema = z
  .object({
    id: uuidSchema,
    userId: uuidSchema,
    sopId: uuidSchema,
    sopVersionId: uuidSchema,
    assignedAt: isoInstantSchema,
    dueAt: isoInstantSchema,
    completedAt: isoInstantSchema.nullable(),
    method: e.m7TrainingMethodSchema.nullable(),
    score: z.number().int().min(0).max(100).nullable(),
    signatureId: uuidSchema.nullable(),
    trainerId: uuidSchema.nullable(),
    status: e.m7TrainingStatusSchema,
  })
  .strict();

/** Corps de `POST /training/assignments/:id/complete` (signature `acknowledged`, DC-M7-02). */
export const m7TrainingCompleteBodySchema = z
  .object({
    method: e.m7TrainingMethodSchema,
    score: z.number().int().min(0).max(100).optional(),
    esign: esignProofSchema,
  })
  .strict();

// ───────────────────────────── Qualifications, fournisseurs, audits ─────────────────────────────

/** Corps d'une qualification (REQ-M7-028). */
export const m7QualificationBodySchema = z
  .object({
    personId: uuidSchema,
    jobDescriptionVersionId: uuidSchema.optional(),
    cvDocumentId: uuidSchema.optional(),
    pvDesignation: z
      .enum(['pv_responsible', 'pv_alternate', 'qhcp', 'qp_rsd', 'aqp_rsd'])
      .optional(),
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
  })
  .strict();

/** Vue d'une qualification. */
export const m7QualificationSchema = m7QualificationBodySchema.extend({ id: uuidSchema }).strict();

/** Corps d'un fournisseur (REQ-M7-004). */
export const m7SupplierBodySchema = z
  .object({
    organizationId: uuidSchema,
    partnerId: uuidSchema.optional(),
    serviceType: e.m7SupplierServiceTypeSchema,
    agreementDocIds: z.array(uuidSchema).default([]),
    /** Données hors Québec : déclenche l'art. 17 (EFVP + entente écrite). */
    dataOutsideQuebec: z.boolean().default(false),
  })
  .strict();

/** Vue d'un fournisseur. */
export const m7SupplierSchema = m7SupplierBodySchema
  .extend({
    id: uuidSchema,
    qualificationStatus: e.m7SupplierQualificationStatusSchema,
    lastAuditAt: isoInstantSchema.nullable(),
    nextReviewAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Corps d'un audit (auditeur indépendant de la PV pour un audit de la PV, REQ-M7-030). */
export const m7AuditBodySchema = z
  .object({
    type: e.m7AuditTypeSchema,
    scope: text,
    auditorPersonId: uuidSchema,
    plannedAt: isoInstantSchema,
    performedAt: isoInstantSchema.optional(),
    reportVersionId: uuidSchema.optional(),
  })
  .strict();

/** Vue d'un audit. */
export const m7AuditSchema = m7AuditBodySchema
  .extend({
    id: uuidSchema,
    performedAt: isoInstantSchema.nullable(),
    reportVersionId: uuidSchema.nullable(),
    managementReviewedAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Corps d'un constat d'audit. */
export const m7AuditFindingBodySchema = z
  .object({ severity: e.m7FindingSeveritySchema, category: gui0063Category, text })
  .strict();

/** Vue d'un constat d'audit. */
export const m7AuditFindingSchema = m7AuditFindingBodySchema
  .extend({ id: uuidSchema, auditId: uuidSchema, capaId: uuidSchema.nullable() })
  .strict();

// ───────────────────────────── Revues d'exploitation ─────────────────────────────

/** Corps d'une revue d'exploitation (périodique, piste d'audit, accès, restauration). */
export const m7ReviewBodySchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('periodic_review'),
      systemId: uuidSchema,
      periodFrom: isoDateSchema,
      periodTo: isoDateSchema,
      conclusion: e.m7PeriodicReviewConclusionSchema,
      documentVersionId: uuidSchema.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('audit_trail_review'),
      scope: label,
      method: z.enum(['targeted', 'random']),
      sampleSize: z.number().int().positive(),
      hashChainOk: z.boolean(),
      findings: text.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('access_review'),
      periodTo: isoDateSchema,
      usersChecked: count,
      removals: count,
      findings: text.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('restore_test'),
      backupDate: isoDateSchema,
      scope: z.enum(['db', 'objects', 'audit_trails']),
      rtoMinutes: count,
      rpoMinutes: count,
      integrityOk: z.boolean(),
      evidenceFileIds: z.array(uuidSchema).min(1),
    })
    .strict(),
]);

/** Vue d'une revue d'exploitation. */
export const m7ReviewSchema = z
  .object({
    id: uuidSchema,
    kind: e.m7ReviewKindSchema,
    performedById: uuidSchema,
    performedAt: isoInstantSchema,
    reviewedById: uuidSchema.nullable(),
    deviationId: uuidSchema.nullable(),
    summary: z.string().nullable(),
  })
  .strict();

// ───────────────────────────── Inspections (sessions déléguées à M0, INT-08) ─────────────────────────────

/** Inspecteur (renseignements professionnels : PII). */
const inspectorIn = z
  .object({ name: piiIn(200, 'inspecteur'), title: piiIn(200, 'inspecteur').optional() })
  .strict();
const inspectorOut = z
  .object({ name: piiOut(200, 'inspecteur'), title: piiOut(200, 'inspecteur').nullable() })
  .strict();

/** Corps de `POST /inspections`. */
export const m7InspectionBodySchema = z
  .object({
    authority: e.m7InspectionAuthoritySchema,
    announcedAt: isoInstantSchema.optional(),
    startAt: isoInstantSchema.optional(),
    endAt: isoInstantSchema.optional(),
    inspectors: z.array(inspectorIn).default([]),
    responseDueAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue d'une inspection. */
export const m7InspectionSchema = z
  .object({
    id: uuidSchema,
    authority: e.m7InspectionAuthoritySchema,
    announcedAt: isoInstantSchema.nullable(),
    startAt: isoInstantSchema.nullable(),
    endAt: isoInstantSchema.nullable(),
    inspectors: z.array(inspectorOut),
    exitNoticeVersionId: uuidSchema.nullable(),
    rating: z.enum(['C', 'NC']).nullable(),
    responseDueAt: isoInstantSchema.nullable(),
    responseSentSubmissionId: uuidSchema.nullable(),
    status: e.m7InspectionStatusSchema,
  })
  .strict();

/** Corps d'une demande d'inspecteur (échéance ≤ 72 h, REQ-M7-033). */
export const m7InspectorRequestBodySchema = z
  .object({ requestedAt: isoInstantSchema, description: text, assigneeId: uuidSchema })
  .strict();

/** Vue d'une demande d'inspecteur. */
export const m7InspectorRequestSchema = m7InspectorRequestBodySchema
  .extend({
    id: uuidSchema,
    inspectionId: uuidSchema,
    dueAt: isoInstantSchema,
    providedAt: isoInstantSchema.nullable(),
    providedRefs: z.array(z.string()),
  })
  .strict();

/** Corps de `POST /inspector-requests/:id/provide` (documents ou exports remis). */
export const m7InspectorRequestProvideBodySchema = z
  .object({ providedRefs: z.array(z.string().trim().min(1).max(300)).min(1) })
  .strict();

/** Corps d'une observation d'inspection. */
export const m7ObservationBodySchema = z
  .object({
    number: z.string().trim().min(1).max(20),
    riskLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    upgraded: z.boolean().default(false),
    repeat: z.boolean().default(false),
    category: gui0063Category,
    text,
  })
  .strict();

/** Vue d'une observation. */
export const m7ObservationSchema = m7ObservationBodySchema
  .extend({
    id: uuidSchema,
    inspectionId: uuidSchema,
    responseText: z.string().nullable(),
    capaIds: z.array(uuidSchema),
  })
  .strict();

/** Corps de `POST /inspections/:id/sessions` (délégué à `POST /api/v1/m0/inspection-sessions`). */
export const m7InspectorSessionBodySchema = z
  .object({
    userId: uuidSchema,
    scopeModules: z.array(moduleRef).min(1),
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
    justification: text,
  })
  .strict()
  .refine((b) => b.endsAt > b.startsAt, { message: 'endsAt > startsAt', path: ['endsAt'] });

/** Lien inspection ↔ session M0. */
export const m7InspectorSessionSchema = z
  .object({
    id: uuidSchema,
    inspectionId: uuidSchema.nullable(),
    /** Session tenue par M0 (`InspectionSession`). */
    m0SessionId: uuidSchema,
    userId: uuidSchema,
    scopeModules: z.array(moduleRef),
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
    openedById: uuidSchema,
    revokedAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Corps de `POST /sessions/:id/copies` : copie conforme remise à l'inspecteur. */
export const m7InspectorCopyBodySchema = z.object({ documentVersionId: uuidSchema }).strict();

/** Copie conforme avec filigrane (REQ-M7-013, REQ-M7-023). */
export const m7InspectorCopySchema = z
  .object({
    sessionId: uuidSchema,
    documentVersionId: uuidSchema,
    watermark: z.string(),
    metadata: z
      .object({
        version: z.string(),
        status: z.string(),
        hashSha256: z.string().nullable(),
        signatures: z.array(
          z.object({ id: uuidSchema, meaning: z.string(), signedAt: z.string() }).strict(),
        ),
      })
      .strict(),
    history: z.array(
      z.object({ at: z.string(), action: z.string(), actorId: z.string() }).strict(),
    ),
  })
  .strict();

/** Chaîne de requête de `GET /dashboards/gvp` (`asOf` reproductible). */
export const m7GvpDashboardQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, asOf: isoInstantSchema.optional() })
  .strict();

/** Indicateurs GUI-0063 (agrégés, sans PII). */
export const m7GvpDashboardSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    asOf: isoInstantSchema,
    indicators: z.array(
      z
        .object({
          code: z.string().regex(/^[a-z][a-z0-9_]*$/),
          category: gui0063Category,
          numerator: count,
          denominator: count,
          rate: z.number().min(0).max(1).nullable(),
          /** Seuil d'alerte atteint (§9). */
          alert: z.boolean(),
          /** Risque potentiel indicatif si l'écart persiste (ne prédit pas la cote de Santé Canada). */
          potentialRisk: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        })
        .strict(),
    ),
    /** Clé i18n de la mention « indicatif ». */
    disclaimerKey: z.string(),
  })
  .strict();

// ───────────────────────────── Confidentialité (Loi 25) ─────────────────────────────

/** Corps d'une EFVP (art. 3.3, 17). */
export const m7EfvpBodySchema = z
  .object({
    trigger: e.m7EfvpTriggerSchema,
    subjectRef: label,
    dataCategories: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1),
    destinations: z.array(label),
    legalRegimeAssessment: text.optional(),
    conclusion: e.m7EfvpConclusionSchema.optional(),
  })
  .strict();

/** Vue d'une EFVP. */
export const m7EfvpSchema = z
  .object({
    id: uuidSchema,
    number: m7NumberSchema,
    trigger: e.m7EfvpTriggerSchema,
    subjectRef: z.string(),
    dataCategories: z.array(z.string()),
    destinations: z.array(z.string()),
    legalRegimeAssessment: z.string().nullable(),
    responsableConsultedAt: isoInstantSchema.nullable(),
    conclusion: e.m7EfvpConclusionSchema.nullable(),
    documentVersionId: uuidSchema.nullable(),
    status: e.m7EfvpStatusSchema,
    nextReviewAt: isoDateSchema.nullable(),
  })
  .strict();

/** Corps d'un transfert hors Québec (art. 17 : EFVP + entente écrite). */
export const m7TransferBodySchema = z
  .object({
    supplierId: uuidSchema.optional(),
    destination: label,
    purpose: text,
    efvpId: uuidSchema,
    agreementDocVersionId: uuidSchema,
    activeFrom: isoDateSchema,
    activeTo: isoDateSchema.optional(),
  })
  .strict();

/** Vue d'un transfert. */
export const m7TransferSchema = m7TransferBodySchema
  .extend({ id: uuidSchema, supplierId: uuidSchema.nullable(), activeTo: isoDateSchema.nullable() })
  .strict();

/** Corps de `POST /privacy/incidents` (signalement par tout employé). */
export const m7IncidentReportBodySchema = z
  .object({
    infoDescription: piiIn(5000, 'incident Loi 25'),
    circumstances: piiIn(5000, 'incident Loi 25'),
    occurredFrom: isoInstantSchema.optional(),
    occurredTo: isoInstantSchema.optional(),
    awareAt: isoInstantSchema,
    affectedCount: count.optional(),
    affectedCountApprox: z.boolean().default(false),
    linkedPvCaseRef: uuidSchema.optional(),
  })
  .strict();

/** Corps des actions `assess`, `notify`, `close` d'un incident. */
export const m7IncidentActionBodySchema = z
  .object({
    riskAssessment: piiIn(10_000, 'incident Loi 25').optional(),
    seriousHarmRisk: z.boolean().optional(),
    measures: piiIn(10_000, 'incident Loi 25').optional(),
    notices: z
      .array(
        z
          .object({
            recipient: e.m7PrivacyNoticeRecipientSchema,
            documentVersionId: uuidSchema,
            /** Avis à la CAI transmis par M6 (`authority = CAI`, DC-M7-05). */
            viaSubmission: z.boolean().default(false),
          })
          .strict(),
      )
      .optional(),
    /** Report des avis (ex. enquête criminelle). */
    deferralReason: reasonSchema.optional(),
    esign: esignProofSchema.optional(),
  })
  .strict();

/** Vue d'un incident (registre, art. 7 du règlement ; textes PII masqués par défaut). */
export const m7IncidentSchema = z
  .object({
    id: uuidSchema,
    number: m7NumberSchema,
    infoDescription: piiOut(5000, 'incident Loi 25'),
    circumstances: piiOut(5000, 'incident Loi 25'),
    occurredFrom: isoInstantSchema.nullable(),
    occurredTo: isoInstantSchema.nullable(),
    awareAt: isoInstantSchema,
    affectedCount: count.nullable(),
    affectedCountApprox: z.boolean(),
    riskAssessment: piiOut(10_000, 'incident Loi 25').nullable(),
    seriousHarmRisk: z.boolean().nullable(),
    caiNoticeAt: isoInstantSchema.nullable(),
    personsNoticeAt: isoInstantSchema.nullable(),
    publicNotice: z.boolean(),
    measures: piiOut(10_000, 'incident Loi 25').nullable(),
    responsableConsultedAt: isoInstantSchema.nullable(),
    status: e.m7PrivacyIncidentStatusSchema,
    retentionUntil: isoDateSchema,
    linkedPvCaseRef: uuidSchema.nullable(),
    ...audit,
  })
  .strict();

// ───────────────────────────── Continuité ─────────────────────────────

/** Corps de `POST /continuity/activations`. */
export const m7ContinuityActivationBodySchema = z
  .object({ level: e.m7ContinuityLevelSchema, reason: reasonSchema })
  .strict();

/** Corps de `PATCH /continuity/activations/:id/close`. */
export const m7ContinuityCloseBodySchema = z
  .object({
    backlogCount: count,
    reconciliationVersionId: uuidSchema.optional(),
    deviationId: uuidSchema.optional(),
  })
  .strict();

/** Vue d'une activation du plan de continuité. */
export const m7ContinuityActivationSchema = z
  .object({
    id: uuidSchema,
    level: e.m7ContinuityLevelSchema,
    startedAt: isoInstantSchema,
    endedAt: isoInstantSchema.nullable(),
    declaredById: uuidSchema,
    reason: z.string(),
    offlineKitVersion: z.string().nullable(),
    backlogCount: count.nullable(),
    reconciliationVersionId: uuidSchema.nullable(),
    deviationId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /continuity/activations/:id/retro-entries` (saisie rétrospective, §3.6). */
export const m7RetroEntryBodySchema = z
  .object({
    entityRef: z.string().regex(/^[a-z][a-z0-9_]*:[0-9a-f-]{36}$/),
    originalScanVersionId: uuidSchema.optional(),
  })
  .strict();

/** Vue d'une saisie rétrospective (`retro_entry`). */
export const m7RetroEntrySchema = z
  .object({
    id: uuidSchema,
    activationId: uuidSchema,
    entityRef: z.string(),
    enteredById: uuidSchema,
    enteredAt: isoInstantSchema,
    originalScanVersionId: uuidSchema.nullable(),
    verifiedById: uuidSchema.nullable(),
    verifiedAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Corps de `POST /continuity/activations/:id/reconciliation` (rapport signé). */
export const m7ReconciliationBodySchema = z
  .object({ reconciliationVersionId: uuidSchema, esign: esignProofSchema })
  .strict();

/** Corps de `POST /continuity/tests` (test annuel du plan). */
export const m7ContinuityTestBodySchema = z
  .object({
    type: e.m7ContinuityTestTypeSchema,
    result: z.enum(['pass', 'pass_with_findings', 'fail']),
    reportVersionId: uuidSchema.optional(),
  })
  .strict();

/** Trousse hors ligne (manifeste ; le rendu PDF/A chiffré est produit par M0). */
export const m7OfflineKitSchema = z
  .object({
    version: z.string(),
    generatedAt: isoInstantSchema,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    forms: z.array(z.string()),
    fallbackChannels: z.array(z.string()),
    worklist: z.object({ openDeadlines: z.number().int().nonnegative() }).strict(),
    sopCodes: z.array(z.string()),
  })
  .strict();

/** Types de dossiers du tableau de suivi de M7 (écrans M7-27 à M7-29). */
export const M7_DOSSIER_KINDS = [
  'system',
  'change',
  'deviation',
  'capa',
  'sop',
  'training',
  'supplier',
  'audit',
  'inspection',
  'inspector_request',
  'privacy_incident',
  'efvp',
  'continuity',
] as const;

/** Chaîne de requête de `GET /dossiers`. */
export const m7DossierQuerySchema = z
  .object({ kind: z.enum(M7_DOSSIER_KINDS).optional() })
  .strict();

/** Dossier de suivi : état, échéance, responsable, prochaine action (sans PII). */
export const m7DossierSchema = z
  .object({
    kind: z.enum(M7_DOSSIER_KINDS),
    id: uuidSchema,
    number: z.string(),
    title: z.string(),
    status: z.string(),
    dueAt: isoInstantSchema.nullable(),
    owner: z.object({ userId: uuidSchema.optional(), role: z.string().optional() }).strict(),
    nextAction: z.string().nullable(),
  })
  .strict();
