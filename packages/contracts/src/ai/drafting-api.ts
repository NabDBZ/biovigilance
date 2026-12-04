/**
 * API et persistance du pipeline de génération de la rédaction assistée du RSA (IA-01 §5.3, §5.4,
 * §7 ; lot L4).
 *
 * - **Demande** : `POST /api/v1/m2/reports/{reportId}/ai-drafts` crée une exécution (`queued`) pour
 *   un rapport `hc_asr` à l'état `compiled` ou `drafting` ; le travailleur (file
 *   {@link AI_DRAFT_QUEUE}) la fait exécuter par l'API sous un compte de service.
 * - **Régénération** d'une section avec une consigne libre du relecteur : la consigne est une
 *   **donnée** (jamais une instruction système), contrôlée par l'`OutboundGuard` comme le reste du
 *   paquet ; seule son empreinte est conservée.
 * - **Persistance** (`ai_draft_run`, `ai_draft_section`) : ajout seulement, **aucun texte envoyé
 *   au modèle** (identifiants et empreintes des passages seulement), aucune PII.
 *
 * L'IA ne signe jamais, ne change jamais le statut du rapport et ne transmet rien : ces routes ne
 * font que proposer un brouillon, injecté ensuite en suggestions (lot L5).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type { ApiRouteDef } from '../api/route.js';
import {
  isoInstantSchema,
  pageRequestQuerySchema,
  pageSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import type { EntityTypeDef } from '../manifest.js';
import type { M2ReportFormat, M2ReportStatus } from '../m2/enums.js';
import { aiProviderKindSchema } from './config.js';
import { aiPassageLabelSchema, aiSectionOutputSchema } from './drafting.js';
import type { AiDraftPermissionCode } from './permissions.js';
import { ASR_HC_AI_SECTION_IDS, asrHcAiSectionIdSchema } from './sections.js';

// ───────────────────────────── Constantes ─────────────────────────────

/** Permission de demande et de régénération. */
export const AI_DRAFT_REQUEST_PERMISSION = 'm2.ai_draft.request' satisfies AiDraftPermissionCode;
/** Permission de lecture de l'état des exécutions. */
export const AI_DRAFT_READ_PERMISSION = 'm2.ai_draft.read' satisfies AiDraftPermissionCode;

/** Seul format de rapport admis (gabarit `TPL-M2-ASR-HC`). */
export const AI_DRAFT_REPORT_FORMAT = 'hc_asr' satisfies M2ReportFormat;
/** États du rapport qui admettent une demande de brouillon. */
export const AI_DRAFT_REPORT_STATUSES = [
  'compiled',
  'drafting',
] as const satisfies readonly M2ReportStatus[];

/** File BullMQ du travailleur (le travailleur ordonnance, l'API exécute). */
export const AI_DRAFT_QUEUE = 'm2.ai_draft';

/** Nature d'une exécution : brouillon complet ou régénération d'une section. */
export const AI_DRAFT_RUN_KINDS = ['full', 'regenerate'] as const;
/** Nature d'une exécution. */
export type AiDraftRunKind = (typeof AI_DRAFT_RUN_KINDS)[number];

/**
 * États d'une exécution : `queued` → `running` → `completed` | `failed` (ou `queued` → `failed`).
 * `completed` signifie que chaque section a été traitée, même si certaines sont `failed` ou
 * `manual_required`.
 */
export const AI_DRAFT_RUN_STATES = ['queued', 'running', 'completed', 'failed'] as const;
/** État d'une exécution. */
export type AiDraftRunState = (typeof AI_DRAFT_RUN_STATES)[number];
/** États terminaux. */
export const AI_DRAFT_TERMINAL_RUN_STATES = [
  'completed',
  'failed',
] as const satisfies readonly AiDraftRunState[];

/** États d'une section générée. */
export const AI_DRAFT_SECTION_STATES = [
  /** Sortie validée par le vérificateur, transmise au `DraftSink` (lot L5). */
  'generated',
  /**
   * Trop de phrases rejetées (seuil `m2.ai.verifier.max_rejected_sentence_ratio`), sortie vide, ou
   * sortie non conforme au schéma après les reprises bornées du fournisseur (`invalid_output`).
   */
  'manual_required',
  /** Paquet refusé (garde sortante), plafond de jetons, fournisseur en échec. */
  'failed',
] as const;
/** État d'une section. */
export type AiDraftSectionState = (typeof AI_DRAFT_SECTION_STATES)[number];

/** Motifs de rejet d'une phrase par le vérificateur déterministe (IA-01 §5.3 point 4). */
export const AI_DRAFT_REJECTION_REASONS = [
  /** Aucune citation. */
  'no_citation',
  /** Citation d'un élément absent du paquet. */
  'unknown_passage',
  /** Extrait qui n'est pas une sous-chaîne exacte du passage (après normalisation des espaces). */
  'quote_mismatch',
  /** Nombre (ou identifiant alphanumérique) absent des passages cités et des agrégats. */
  'unsupported_number',
  /** Date absente des passages cités et des agrégats. */
  'unsupported_date',
  /** Dose (valeur et unité) absente des passages cités et des agrégats. */
  'unsupported_dose',
] as const;
/** Motif de rejet d'une phrase. */
export type AiDraftRejectionReason = (typeof AI_DRAFT_REJECTION_REASONS)[number];
/** Schéma d'un {@link AiDraftRejectionReason}. */
export const aiDraftRejectionReasonSchema = z.enum(AI_DRAFT_REJECTION_REASONS);

/** Motifs d'échec d'une section ou d'une exécution (codes, sans texte libre). */
export const aiDraftFailureReasonSchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);

// ───────────────────────────── Entités auditées ─────────────────────────────

/** Type d'entité auditée : exécution. */
export const AI_DRAFT_RUN_ENTITY_TYPE = 'ai_draft_run';
/** Type d'entité auditée : section générée. */
export const AI_DRAFT_SECTION_ENTITY_TYPE = 'ai_draft_section';

/** Types d'entité du pipeline (manifeste de M2 ; aucune PII ; ajout seulement). */
export const AI_DRAFT_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm2',
    type: AI_DRAFT_RUN_ENTITY_TYPE,
    labelKey: 'm2.entities.ai_draft_run',
    regulated: true,
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: (id) => `/m2/ai/drafts/${id}`,
    searchable: false,
  },
  {
    module: 'm2',
    type: AI_DRAFT_SECTION_ENTITY_TYPE,
    labelKey: 'm2.entities.ai_draft_section',
    regulated: true,
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: (id) => `/m2/ai/draft-sections/${id}`,
    searchable: false,
  },
];

// ───────────────────────────── Corps des requêtes ─────────────────────────────

/** Corps de `POST …/ai-drafts`. */
export const aiDraftRequestBodySchema = z
  .object({
    /** Sections à rédiger ; toutes les sections IA par défaut. */
    sections: z
      .array(asrHcAiSectionIdSchema)
      .min(1)
      .max(ASR_HC_AI_SECTION_IDS.length)
      .refine((a) => new Set(a).size === a.length, 'sections en double')
      .optional(),
    /** Sources décochées par l'utilisateur (IA-01 §1, étape 2) : jamais envoyées. */
    excludeSourceDocumentIds: z
      .array(uuidSchema)
      .max(500)
      .refine((a) => new Set(a).size === a.length, 'sources en double')
      .optional(),
  })
  .strict();
/** Corps d'une demande de brouillon. */
export type AiDraftRequestBody = z.infer<typeof aiDraftRequestBodySchema>;

/** Corps de `POST …/ai-drafts/sections/{sectionId}/regenerate`. */
export const aiDraftRegenerateBodySchema = z
  .object({
    /**
     * Consigne libre du relecteur (« plus court », « détailler l'article 2 »…). Traitée comme une
     * donnée du paquet, contrôlée par la garde sortante ; seule son empreinte est conservée.
     */
    instruction: z.string().trim().min(1).max(500),
    excludeSourceDocumentIds: z
      .array(uuidSchema)
      .max(500)
      .refine((a) => new Set(a).size === a.length, 'sources en double')
      .optional(),
  })
  .strict();
/** Corps d'une régénération. */
export type AiDraftRegenerateBody = z.infer<typeof aiDraftRegenerateBodySchema>;

/** Paramètres : rapport. */
export const aiDraftReportParamsSchema = z.object({ reportId: uuidSchema }).strict();
/** Paramètres : exécution d'un rapport. */
export const aiDraftRunParamsSchema = z
  .object({ reportId: uuidSchema, runId: uuidSchema })
  .strict();
/** Paramètres : section d'un rapport. */
export const aiDraftSectionParamsSchema = z
  .object({ reportId: uuidSchema, sectionId: asrHcAiSectionIdSchema })
  .strict();

// ───────────────────────────── Vues ─────────────────────────────

/** Élément du paquet tel que conservé : identifiants et empreintes, jamais le texte. */
export const aiDraftInputRefSchema = z
  .object({
    label: aiPassageLabelSchema,
    kind: z.enum(['passage', 'aggregate']),
    passageId: uuidSchema.optional(),
    sourceDocumentId: uuidSchema.optional(),
    /** Nom technique de l'agrégat (aucune valeur). */
    aggregate: z.string().optional(),
    sha256: sha256HexSchema,
  })
  .strict();
/** Élément du paquet conservé. */
export type AiDraftInputRef = z.infer<typeof aiDraftInputRefSchema>;

/** Phrase rejetée par le vérificateur, avec ses motifs. */
export const aiDraftRejectedSentenceSchema = z
  .object({
    paragraph: z.number().int().min(0),
    sentence: z.number().int().min(0),
    text: z.string(),
    reasons: z
      .array(
        z
          .object({
            reason: aiDraftRejectionReasonSchema,
            /** Étiquette citée en cause, le cas échéant. */
            passage: z.string().optional(),
            /** Jetons non justifiés (nombres, dates, doses), tels qu'écrits. */
            tokens: z.array(z.string()).optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
/** Phrase rejetée. */
export type AiDraftRejectedSentence = z.infer<typeof aiDraftRejectedSentenceSchema>;

/** Section générée (vue). */
export const aiDraftSectionViewSchema = z
  .object({
    id: uuidSchema,
    runId: uuidSchema,
    sectionId: asrHcAiSectionIdSchema,
    state: z.enum(AI_DRAFT_SECTION_STATES),
    /** Sortie validée (phrases rejetées retirées) ; absente si la section a échoué. */
    output: aiSectionOutputSchema.nullable(),
    rejected: z.array(aiDraftRejectedSentenceSchema),
    sentenceCount: z.number().int().min(0),
    rejectedCount: z.number().int().min(0),
    failureReason: aiDraftFailureReasonSchema.nullable(),
    inputs: z.array(aiDraftInputRefSchema),
    /** Empreinte du paquet canonique envoyé. */
    inputSha256: sha256HexSchema.nullable(),
    instructionsSha256: sha256HexSchema,
    inputTokens: z.number().int().min(0),
    outputTokens: z.number().int().min(0),
    createdAt: isoInstantSchema,
  })
  .strict();
/** Section générée. */
export type AiDraftSectionView = z.infer<typeof aiDraftSectionViewSchema>;

/** Exécution (vue). */
export const aiDraftRunViewSchema = z
  .object({
    id: uuidSchema,
    reportId: uuidSchema,
    kind: z.enum(AI_DRAFT_RUN_KINDS),
    state: z.enum(AI_DRAFT_RUN_STATES),
    sections: z.array(asrHcAiSectionIdSchema),
    excludedSourceDocumentIds: z.array(uuidSchema),
    requestedBy: uuidSchema,
    provider: aiProviderKindSchema,
    modelId: z.string(),
    promptVersion: z.string(),
    snapshotId: uuidSchema,
    snapshotSha256: sha256HexSchema,
    /** Empreinte de la consigne de régénération (le texte n'est jamais conservé). */
    regenerationHintSha256: sha256HexSchema.nullable(),
    inputTokens: z.number().int().min(0),
    outputTokens: z.number().int().min(0),
    durationMs: z.number().int().min(0).nullable(),
    failureReason: aiDraftFailureReasonSchema.nullable(),
    createdAt: isoInstantSchema,
    startedAt: isoInstantSchema.nullable(),
    finishedAt: isoInstantSchema.nullable(),
    /** Sections traitées, dans l'ordre (vide tant que l'exécution n'a pas commencé). */
    results: z.array(aiDraftSectionViewSchema),
  })
  .strict();
/** Exécution. */
export type AiDraftRunView = z.infer<typeof aiDraftRunViewSchema>;

/** Page d'exécutions d'un rapport (plus récentes d'abord). */
export const aiDraftRunListSchema = pageSchema(aiDraftRunViewSchema);
/** Page d'exécutions. */
export type AiDraftRunList = z.infer<typeof aiDraftRunListSchema>;

/** Bilan d'un passage du travailleur (compteurs seulement, aucune PII). */
export const aiDraftProcessResultSchema = z
  .object({
    ranAt: isoInstantSchema,
    counts: z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), z.number().int().min(0)),
  })
  .strict();
/** Bilan d'un passage du travailleur. */
export type AiDraftProcessResult = z.infer<typeof aiDraftProcessResultSchema>;

// ───────────────────────────── Routes ─────────────────────────────

const REPORT = '/api/v1/m2/reports/{reportId}/ai-drafts';

/** Routes du pipeline de génération (OpenAPI). */
export const AI_DRAFT_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm2',
    method: 'post',
    path: REPORT,
    operationId: 'aiRequestDraft',
    summary:
      'Demander un brouillon du RSA à l’assistant (rapport hc_asr, compilé ou en rédaction) ; exécution en arrière-plan',
    access: AI_DRAFT_REQUEST_PERMISSION,
    request: { params: aiDraftReportParamsSchema, body: aiDraftRequestBodySchema },
    responses: [{ status: 202, description: 'Exécution en file', schema: aiDraftRunViewSchema }],
    tags: ['ai-drafts'],
  },
  {
    module: 'm2',
    method: 'get',
    path: REPORT,
    operationId: 'aiListDrafts',
    summary: 'Exécutions de l’assistant pour un rapport (plus récentes d’abord) et leurs sections',
    access: AI_DRAFT_READ_PERMISSION,
    request: { params: aiDraftReportParamsSchema, query: pageRequestQuerySchema },
    responses: [{ status: 200, description: 'Succès', schema: aiDraftRunListSchema }],
    tags: ['ai-drafts'],
  },
  {
    module: 'm2',
    method: 'get',
    path: `${REPORT}/{runId}`,
    operationId: 'aiGetDraft',
    summary: 'État d’une exécution de l’assistant et de ses sections',
    access: AI_DRAFT_READ_PERMISSION,
    request: { params: aiDraftRunParamsSchema },
    responses: [{ status: 200, description: 'Succès', schema: aiDraftRunViewSchema }],
    tags: ['ai-drafts'],
  },
  {
    module: 'm2',
    method: 'post',
    path: `${REPORT}/sections/{sectionId}/regenerate`,
    operationId: 'aiRegenerateDraftSection',
    summary:
      'Régénérer une section avec une consigne du relecteur (donnée contrôlée, jamais instruction système)',
    access: AI_DRAFT_REQUEST_PERMISSION,
    request: { params: aiDraftSectionParamsSchema, body: aiDraftRegenerateBodySchema },
    responses: [{ status: 200, description: 'Section régénérée', schema: aiDraftRunViewSchema }],
    tags: ['ai-drafts'],
  },
  {
    module: 'm2',
    method: 'post',
    path: '/api/v1/m2/ai-drafts/process',
    operationId: 'aiProcessDrafts',
    summary: 'Exécuter les brouillons en file (compte de service du travailleur, file m2.ai_draft)',
    access: 'service_account',
    responses: [{ status: 200, description: 'Bilan', schema: aiDraftProcessResultSchema }],
    tags: ['ai-drafts'],
  },
];
