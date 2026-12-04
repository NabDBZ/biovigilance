/**
 * Relecture, contrôle qualité et approbation du brouillon de l'assistant (IA-01 §1 étapes 2 et 4 à
 * 7, §7 ; lot L7).
 *
 * - **Statut par section** : *Brouillon IA* (`ai_draft`) → *En relecture* (`in_review`) → *Relue*
 *   (`reviewed`, permission `m2.ai_draft.review`) → *QA faite* (`qa_done`, permission
 *   `m2.ai_draft.qa`). Persistance en **ajout seulement** : un événement par changement
 *   (`ai_review_event`), audité. Une régénération postérieure ramène la section à *Brouillon IA*.
 * - **Séparation des tâches** : la personne qui marque une section *QA faite* n'est pas celle qui
 *   l'a marquée *Relue*.
 * - **Liste de contrôle QA** par section : items lus au registre de configuration
 *   ({@link AI_QA_CHECKLIST_SETTING}) ; trois contrôles automatiques possibles (chiffres,
 *   « [À JUSTIFIER] » restant, citations ouvertes par le relecteur).
 * - **Ouverture d'une citation** : `POST …/ai-review/citations/opened`, appelée par la visionneuse
 *   (lot L6) à chaque ouverture ; journalisée en ajout seulement (`ai_citation_open`).
 * - **Barrière avant `in_review`** (workflow M2) : toutes les sections IA *QA faite* et inchangées
 *   depuis, aucune suggestion non résolue, bibliographie (annexe 7) réappliquée, aucune exécution
 *   en cours. La signature reste celle de M2 (`authored`, `reviewed`, `approved`) ; la mention
 *   « Rédaction assistée par IA » est inscrite au manifeste de signature. L'IA ne signe jamais.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type { ApiRouteDef } from '../api/route.js';
import { isoInstantSchema, localeSchema, uuidSchema } from '../common.js';
import type { EntityTypeDef } from '../manifest.js';
import { AI_QA_CHECKLIST_SETTING_DEF } from './config.js';
import type { AiDraftPermissionCode } from './permissions.js';
import { asrHcAiSectionIdSchema } from './sections.js';
import { AI_SOURCE_TYPES } from './sources.js';

// ───────────────────────────── Permissions ─────────────────────────────

/** Relecture : *En relecture*, *Relue*, ouverture des citations, réapplication de l'annexe 7. */
export const AI_REVIEW_PERMISSION = 'm2.ai_draft.review' satisfies AiDraftPermissionCode;
/** Contrôle qualité : *QA faite*. */
export const AI_QA_PERMISSION = 'm2.ai_draft.qa' satisfies AiDraftPermissionCode;
/** Lecture de l'état de relecture. */
export const AI_REVIEW_READ_PERMISSION = 'm2.ai_draft.read' satisfies AiDraftPermissionCode;
/** Liste des sources qui seront lues (écran de confirmation, IA-01 §1 étape 2). */
export const AI_SOURCE_PREVIEW_PERMISSION = 'm2.ai_draft.request' satisfies AiDraftPermissionCode;

// ───────────────────────────── Statuts ─────────────────────────────

/** Statuts d'une section rédigée par l'assistant, dans l'ordre du parcours. */
export const AI_REVIEW_SECTION_STATUSES = ['ai_draft', 'in_review', 'reviewed', 'qa_done'] as const;
/** Statut d'une section. */
export type AiReviewSectionStatus = (typeof AI_REVIEW_SECTION_STATUSES)[number];
/** Schéma d'un {@link AiReviewSectionStatus}. */
export const aiReviewSectionStatusSchema = z.enum(AI_REVIEW_SECTION_STATUSES);

/** Statuts qu'un humain peut demander (`ai_draft` ne résulte que d'une génération). */
export const AI_REVIEW_TARGET_STATUSES = [
  'in_review',
  'reviewed',
  'qa_done',
] as const satisfies readonly AiReviewSectionStatus[];
/** Statut demandé. */
export type AiReviewTargetStatus = (typeof AI_REVIEW_TARGET_STATUSES)[number];

/**
 * Transitions permises : statut visé → statuts de départ et permission. `in_review` depuis
 * `reviewed` ou `qa_done` rouvre la section (correction après relecture ou QA).
 */
export const AI_REVIEW_TRANSITIONS: Readonly<
  Record<
    AiReviewTargetStatus,
    { from: readonly AiReviewSectionStatus[]; permission: AiDraftPermissionCode }
  >
> = {
  in_review: { from: ['ai_draft', 'reviewed', 'qa_done'], permission: AI_REVIEW_PERMISSION },
  reviewed: { from: ['ai_draft', 'in_review'], permission: AI_REVIEW_PERMISSION },
  qa_done: { from: ['reviewed'], permission: AI_QA_PERMISSION },
};

// ───────────────────────────── Liste de contrôle QA ─────────────────────────────

/** Contrôles automatiques disponibles pour un item de la liste. */
export const AI_QA_AUTO_CHECKS = [
  /** Chaque nombre, date ou dose de la section figure dans l'instantané ou les passages cités. */
  'figures',
  /** Aucun marqueur « [À JUSTIFIER] » / « [TO BE JUSTIFIED] » dans la section. */
  'to_justify',
  /** Chaque citation de la section a été ouverte au moins une fois par le relecteur. */
  'citations_opened',
] as const;
/** Contrôle automatique. */
export type AiQaAutoCheck = (typeof AI_QA_AUTO_CHECKS)[number];

/** Item de la liste de contrôle (registre de configuration). */
export const aiQaChecklistItemSchema = z
  .object({
    /** Code stable ; libellé `m2.ai_review.checklist.items.<code>` s'il existe. */
    code: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
    /** Contrôle automatique ; absent = confirmation humaine seulement. */
    auto: z.enum(AI_QA_AUTO_CHECKS).optional(),
    /** Libellé fourni par le registre pour un item sans clé i18n (FR et EN). */
    label: z
      .object({ fr: z.string().min(1).max(200), en: z.string().min(1).max(200) })
      .strict()
      .optional(),
  })
  .strict();
/** Item de la liste de contrôle. */
export type AiQaChecklistItem = z.infer<typeof aiQaChecklistItemSchema>;

/** Liste de contrôle QA (au moins un item, codes uniques). */
export const aiQaChecklistSchema = z
  .array(aiQaChecklistItemSchema)
  .min(1)
  .max(30)
  .refine((a) => new Set(a.map((i) => i.code)).size === a.length, 'codes en double');

/** Clé du registre de configuration de la liste de contrôle QA. */
export const AI_QA_CHECKLIST_SETTING = AI_QA_CHECKLIST_SETTING_DEF.key;

/**
 * Liste prudente (IA-01 §7), valeur par défaut du registre : chiffres identiques à l'instantané ;
 * chaque citation ouverte par le relecteur ; aucun « [À JUSTIFIER] » restant ; cohérence avec la
 * monographie ; langue et terminologie. Les trois premiers items sont aussi vérifiés
 * automatiquement.
 */
export const AI_QA_DEFAULT_CHECKLIST: readonly AiQaChecklistItem[] = aiQaChecklistSchema.parse(
  AI_QA_CHECKLIST_SETTING_DEF.prudentDefault,
);

/** Résultat d'un item pour une section. */
export const AI_QA_ITEM_STATES = [
  /** Contrôle automatique réussi. */
  'passed',
  /** Contrôle automatique en échec : la QA est refusée. */
  'failed',
  /** Confirmation humaine attendue (case à cocher). */
  'manual',
] as const;

// ───────────────────────────── Corps des requêtes ─────────────────────────────

/** Paramètres : section d'un rapport (relecture). */
export const aiReviewSectionParamsSchema = z
  .object({ reportId: uuidSchema, sectionId: asrHcAiSectionIdSchema })
  .strict();

/** Corps de `POST …/ai-review/sections/{sectionId}/status`. */
export const aiReviewStatusBodySchema = z
  .object({
    status: z.enum(AI_REVIEW_TARGET_STATUSES),
    /**
     * `qa_done` : codes des items de la liste confirmés par la personne qui fait la QA. Tous les
     * items doivent être confirmés et les contrôles automatiques réussis.
     */
    confirmedItems: z
      .array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/))
      .max(30)
      .refine((a) => new Set(a).size === a.length, 'items en double')
      .optional(),
  })
  .strict();
/** Corps d'un changement de statut. */
export type AiReviewStatusBody = z.infer<typeof aiReviewStatusBodySchema>;

/**
 * Corps de `POST …/ai-review/citations/opened` (visionneuse, lot L6) : une ouverture de citation
 * par le relecteur. Une donnée d'instantané (`snapshot_aggregate`) n'a ni passage ni source.
 */
export const aiCitationOpenedBodySchema = z
  .object({
    passageId: uuidSchema.nullable(),
    sourceDocumentId: uuidSchema.nullable(),
    sourceType: z.enum(AI_SOURCE_TYPES),
    /** Empreinte de la citation (`attrs.sha256` de la marque `citation`). */
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** Section du document où figure la citation, si connue. */
    sectionId: asrHcAiSectionIdSchema.optional(),
  })
  .strict()
  .refine(
    (b) =>
      (b.sourceType === 'snapshot_aggregate') === (b.passageId === null) &&
      (b.passageId === null) === (b.sourceDocumentId === null),
    { message: 'passage et source obligatoires (sauf donnée d’instantané)', path: ['passageId'] },
  );
/** Ouverture d'une citation. */
export type AiCitationOpenedBody = z.infer<typeof aiCitationOpenedBodySchema>;

// ───────────────────────────── Vues ─────────────────────────────

/** Item de la liste de contrôle évalué pour une section. */
export const aiQaChecklistResultSchema = z
  .object({
    code: z.string(),
    auto: z.enum(AI_QA_AUTO_CHECKS).nullable(),
    label: z.object({ fr: z.string(), en: z.string() }).strict().nullable(),
    state: z.enum(AI_QA_ITEM_STATES),
    /** Éléments en cause (nombres non justifiés, nombre de citations non ouvertes…). */
    details: z.array(z.string().max(200)).max(50),
  })
  .strict();
/** Item évalué. */
export type AiQaChecklistResult = z.infer<typeof aiQaChecklistResultSchema>;

/** Événement de statut (historique). */
export const aiReviewEventViewSchema = z
  .object({
    id: uuidSchema,
    status: aiReviewSectionStatusSchema,
    actorId: uuidSchema,
    at: isoInstantSchema,
  })
  .strict();

/** Section IA du rapport (vue). */
export const aiReviewSectionViewSchema = z
  .object({
    sectionId: asrHcAiSectionIdSchema,
    /** Statut effectif ; `null` si l'assistant n'a rien proposé pour cette section. */
    status: aiReviewSectionStatusSchema.nullable(),
    /** Dernière génération acceptée par le vérificateur (`generated`). */
    lastGeneratedAt: isoInstantSchema.nullable(),
    /** Dernier état de génération (`generated`, `manual_required`, `failed`). */
    lastGenerationState: z.enum(['generated', 'manual_required', 'failed']).nullable(),
    reviewedBy: uuidSchema.nullable(),
    reviewedAt: isoInstantSchema.nullable(),
    qaBy: uuidSchema.nullable(),
    qaAt: isoInstantSchema.nullable(),
    /** Suggestions (insertions, suppressions) encore présentes dans la section. */
    unresolvedSuggestions: z.number().int().min(0),
    /** Citations de la section et citations ouvertes par le relecteur (ou par l'appelant). */
    citations: z
      .object({ total: z.number().int().min(0), opened: z.number().int().min(0) })
      .strict(),
    /** La section a changé depuis sa QA (la barrière la refuse). */
    changedSinceQa: z.boolean(),
    checklist: z.array(aiQaChecklistResultSchema),
    history: z.array(aiReviewEventViewSchema),
  })
  .strict();
/** Section IA. */
export type AiReviewSectionView = z.infer<typeof aiReviewSectionViewSchema>;

/** Motifs de blocage de la mise en revue. */
export const AI_REVIEW_GATE_BLOCKERS = [
  /** Une section IA n'est pas *QA faite*. */
  'section_not_qa_done',
  /** Une section IA a changé depuis sa QA. */
  'section_changed_since_qa',
  /** Des suggestions ne sont ni acceptées ni refusées. */
  'unresolved_suggestions',
  /** L'annexe 7 et la numérotation des citations ne sont pas à jour. */
  'bibliography_stale',
  /** Une exécution de l'assistant est en file ou en cours. */
  'draft_in_progress',
  /** Le rapport n'a pas de document de travail lisible. */
  'document_missing',
] as const;
/** Motif de blocage. */
export type AiReviewGateBlocker = (typeof AI_REVIEW_GATE_BLOCKERS)[number];

/** Barrière avant `in_review`. */
export const aiReviewGateSchema = z
  .object({
    ready: z.boolean(),
    blockers: z.array(
      z
        .object({
          code: z.enum(AI_REVIEW_GATE_BLOCKERS),
          sectionId: asrHcAiSectionIdSchema.optional(),
        })
        .strict(),
    ),
  })
  .strict();
/** Barrière. */
export type AiReviewGate = z.infer<typeof aiReviewGateSchema>;

/** Mention de l'assistance IA (manifeste de signature). */
export const aiDisclosureSchema = z
  .object({
    modelIds: z.array(z.string()),
    promptVersions: z.array(z.string()),
    /** Texte inscrit au manifeste, dans la langue du rapport. */
    text: z.string(),
    language: localeSchema,
  })
  .strict();
/** Mention de l'assistance IA. */
export type AiDisclosure = z.infer<typeof aiDisclosureSchema>;

/** État de relecture d'un rapport (`GET …/ai-review`). */
export const aiReviewViewSchema = z
  .object({
    reportId: uuidSchema,
    /** Flag `m2.ai.asr_drafting.enabled`. */
    enabled: z.boolean(),
    /** Au moins une exécution de l'assistant existe pour ce rapport. */
    aiAssisted: z.boolean(),
    /** Dernière exécution (état et sections) ; `null` s'il n'y en a pas. */
    latestRun: z
      .object({
        id: uuidSchema,
        kind: z.enum(['full', 'regenerate']),
        state: z.enum(['queued', 'running', 'completed', 'failed']),
        sections: z.array(asrHcAiSectionIdSchema),
        done: z.array(asrHcAiSectionIdSchema),
      })
      .strict()
      .nullable(),
    disclosure: aiDisclosureSchema.nullable(),
    sections: z.array(aiReviewSectionViewSchema),
    gate: aiReviewGateSchema,
  })
  .strict();
/** État de relecture d'un rapport. */
export type AiReviewView = z.infer<typeof aiReviewViewSchema>;

/** Source qui sera lue par l'assistant (écran de confirmation). */
export const aiDraftSourcePreviewItemSchema = z
  .object({
    id: uuidSchema,
    type: z.enum(AI_SOURCE_TYPES),
    title: z.string(),
    language: z.string(),
    publishedOn: z.string().nullable(),
  })
  .strict();
/** Sources candidates d'un rapport (`GET …/ai-draft-sources`). */
export const aiDraftSourcePreviewSchema = z
  .object({ items: z.array(aiDraftSourcePreviewItemSchema) })
  .strict();
/** Sources candidates. */
export type AiDraftSourcePreview = z.infer<typeof aiDraftSourcePreviewSchema>;

/** Ouverture journalisée. */
export const aiCitationOpenedViewSchema = z
  .object({ id: uuidSchema, openedAt: isoInstantSchema })
  .strict();

// ───────────────────────────── Entités auditées ─────────────────────────────

/** Type d'entité auditée : changement de statut d'une section. */
export const AI_REVIEW_EVENT_ENTITY_TYPE = 'ai_review_event';
/** Type d'entité auditée : ouverture d'une citation. */
export const AI_CITATION_OPEN_ENTITY_TYPE = 'ai_citation_open';

/** Types d'entité de la relecture (manifeste de M2 ; aucune PII ; ajout seulement). */
export const AI_REVIEW_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm2',
    type: AI_REVIEW_EVENT_ENTITY_TYPE,
    labelKey: 'm2.entities.ai_review_event',
    regulated: true,
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: (id) => `/m2/ai/review-events/${id}`,
    searchable: false,
  },
  {
    module: 'm2',
    type: AI_CITATION_OPEN_ENTITY_TYPE,
    labelKey: 'm2.entities.ai_citation_open',
    regulated: true,
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: (id) => `/m2/ai/citation-opens/${id}`,
    searchable: false,
  },
];

// ───────────────────────────── Routes ─────────────────────────────

const REVIEW = '/api/v1/m2/reports/{reportId}/ai-review';
const reportParams = z.object({ reportId: uuidSchema }).strict();

/** Routes de la relecture et de la QA (OpenAPI). */
export const AI_REVIEW_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm2',
    method: 'get',
    path: '/api/v1/m2/reports/{reportId}/ai-draft-sources',
    operationId: 'aiPreviewDraftSources',
    summary:
      'Sources que l’assistant lira pour ce rapport (écran de confirmation ; à décocher par excludeSourceDocumentIds)',
    access: AI_SOURCE_PREVIEW_PERMISSION,
    request: { params: reportParams },
    responses: [{ status: 200, description: 'Succès', schema: aiDraftSourcePreviewSchema }],
    tags: ['ai-review'],
  },
  {
    module: 'm2',
    method: 'get',
    path: REVIEW,
    operationId: 'aiGetReview',
    summary:
      'État de relecture : statut et liste de contrôle QA par section, mention IA, barrière avant la revue',
    access: AI_REVIEW_READ_PERMISSION,
    request: { params: reportParams },
    responses: [{ status: 200, description: 'Succès', schema: aiReviewViewSchema }],
    tags: ['ai-review'],
  },
  {
    module: 'm2',
    method: 'post',
    path: `${REVIEW}/sections/{sectionId}/status`,
    operationId: 'aiSetReviewSectionStatus',
    summary:
      'Changer le statut d’une section (En relecture, Relue : m2.ai_draft.review ; QA faite : m2.ai_draft.qa, autre personne que le relecteur)',
    // Accès de la route : lecture ; la permission de la transition (`AI_REVIEW_TRANSITIONS`) est
    // vérifiée par le service. Sinon le rôle `qa`, qui n'a que `m2.ai_draft.qa`, ne peut pas
    // faire la QA (IA-01 lot L8).
    access: AI_REVIEW_READ_PERMISSION,
    request: { params: aiReviewSectionParamsSchema, body: aiReviewStatusBodySchema },
    responses: [{ status: 200, description: 'Statut enregistré', schema: aiReviewViewSchema }],
    tags: ['ai-review'],
  },
  {
    module: 'm2',
    method: 'post',
    path: `${REVIEW}/citations/opened`,
    operationId: 'aiLogCitationOpened',
    summary:
      'Journaliser l’ouverture d’une citation par le relecteur (visionneuse de sources, liste de contrôle QA)',
    access: AI_REVIEW_PERMISSION,
    request: { params: reportParams, body: aiCitationOpenedBodySchema },
    responses: [
      { status: 201, description: 'Ouverture journalisée', schema: aiCitationOpenedViewSchema },
    ],
    tags: ['ai-review'],
  },
  {
    module: 'm2',
    method: 'post',
    path: `${REVIEW}/bibliography`,
    operationId: 'aiReapplyBibliography',
    summary:
      'Réappliquer la bibliographie (numérotation des citations et annexe 7) au brouillon du rapport',
    access: AI_REVIEW_PERMISSION,
    request: { params: reportParams },
    responses: [{ status: 200, description: 'Annexe 7 à jour', schema: aiReviewViewSchema }],
    tags: ['ai-review'],
  },
];
