/**
 * Vues du poste de travail de M1 (lot M1-20, écrans §9.2 et §9.4) : liste des cas, fiche du cas
 * (bandeau : état, échéance, responsable, prochaine action ; sections de la version), motifs de
 * démasquage des PII (code d'une liste paramétrée, jamais de texte libre dans l'URL) et liste des
 * messages E2B (suivi des ACK, §9.8). Ce sont les formes réellement servies par l'API ; elles
 * remplacent `caseSummarySchema` et `caseViewSchema` au catalogue des routes (écart M1-19).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoInstantSchema, uuidSchema } from '../common.js';
import { deadlineStatusSchema } from '../enums.js';
import {
  caseStatusSchema,
  reportTypeSchema,
  versionKindSchema,
  versionStatusSchema,
} from './enums.js';
import { caseNumberSchema, meddraVersionSchema, versionNoSchema } from './pii.js';
import { messageViewSchema } from './workflow.js';

/**
 * Motifs de démasquage des PII (`GET /cases/{id}?unmask=<code>`, permission `m1.pii.unmask`,
 * audit `view_pii`). Liste **provisoire** à confirmer par Biomed (procédure de protection des
 * renseignements personnels, Loi 25) ; aucun texte libre.
 */
export const M1_UNMASK_REASONS = [
  /** Évaluation médicale du cas (médecin évaluateur). */
  'medical_assessment',
  /** Prise de contact pour un suivi (déclarant). */
  'followup_contact',
  /** Évaluation d'un doublon potentiel. */
  'duplicate_assessment',
  /** Demande d'une autorité (Santé Canada) ou d'un partenaire contractuel. */
  'regulatory_request',
  /** Vérification de la qualité des données saisies. */
  'data_quality_check',
] as const;
/** Motif de démasquage. */
export type M1UnmaskReason = (typeof M1_UNMASK_REASONS)[number];
/** Schéma d'un {@link M1UnmaskReason}. */
export const m1UnmaskReasonSchema = z.enum(M1_UNMASK_REASONS);

/** Rôle responsable de la prochaine action selon l'état du cas (§3.3, §4). */
export const caseOwnerRoleSchema = z.enum(['pv_specialist', 'medical_reviewer', 'pv_head', 'none']);

/** Échéance résumée d'un cas. */
export const caseDeadlineSummarySchema = z
  .object({
    id: uuidSchema,
    rule: z.string(),
    dueAt: isoInstantSchema,
    status: deadlineStatusSchema,
    metAt: isoInstantSchema.optional(),
  })
  .strict();

/** Ligne de la liste des cas (`GET /cases`), sans PII. */
export const caseListItemSchema = z
  .object({
    id: uuidSchema,
    caseNumber: caseNumberSchema,
    safetyReportId: z.string().max(100),
    status: caseStatusSchema,
    isSerious: z.boolean(),
    isDomestic: z.boolean(),
    reportType: reportTypeSchema,
    day0At: isoInstantSchema,
    initialReceiptAt: isoInstantSchema,
    occurrenceCountry: z.string().max(2).nullable(),
    /** Clé i18n `m1.next.<clé>` de la prochaine action attendue. */
    nextAction: z.string().max(64),
    ownerRole: caseOwnerRoleSchema,
    updatedAt: isoInstantSchema,
    deadline: caseDeadlineSummarySchema.nullable(),
  })
  .strict();
/** Ligne de la liste des cas. */
export type CaseListItem = z.infer<typeof caseListItemSchema>;

/** Réponse de `GET /cases`. */
export const caseListResultSchema = z.object({ items: z.array(caseListItemSchema) }).strict();

/** Version affichée (en-tête ; les sections sont servies à part). */
export const caseWorkspaceVersionSchema = z
  .object({
    id: uuidSchema,
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    kind: versionKindSchema,
    status: versionStatusSchema,
    latestInfoAt: isoInstantSchema,
    significantNewInfo: z.boolean(),
    day0At: isoInstantSchema.optional(),
    changeSummary: z.string().max(2000),
    meddraVersion: meddraVersionSchema,
    reviewSignatureId: uuidSchema.optional(),
    approvalSignatureId: uuidSchema.optional(),
    lockedAt: isoInstantSchema.optional(),
  })
  .passthrough();

/** Valeur masquée d'un champ PII chiffré (`{ masked: true }`). */
export const maskedFieldSchema = z.object({ masked: z.literal(true) }).strict();

/**
 * Fiche du cas (`GET /cases/{id}`) : bandeau, version, sections C à H de la version (PII masquée
 * par défaut ; en clair seulement après démasquage motivé et audité), échéances.
 */
export const caseWorkspaceSchema = z
  .object({
    case: caseListItemSchema.omit({ deadline: true }),
    version: caseWorkspaceVersionSchema,
    /** Sections de la version (formes de stockage, index aveugles retirés). */
    sections: z.record(z.string(), z.unknown()),
    deadlines: z.array(caseDeadlineSummarySchema),
    nearestDeadline: caseDeadlineSummarySchema.nullable(),
    /** Vrai si les PII sont en clair dans cette réponse (audit `view_pii`). */
    unmasked: z.boolean(),
    unmaskReason: m1UnmaskReasonSchema.optional(),
  })
  .strict();
/** Fiche du cas. */
export type CaseWorkspace = z.infer<typeof caseWorkspaceSchema>;

/** Requête de `GET /messages` (suivi des ACK). */
export const messageListQuerySchema = z
  .object({
    status: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

/** Réponse de `GET /messages` et de `GET /cases/{id}/messages`. */
export const messageListResultSchema = z.object({ items: z.array(messageViewSchema) }).strict();
