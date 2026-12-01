/**
 * Schémas Zod des entrées et sorties REST de M0 (`/api/v1/m0/...`, M0 §7.2).
 *
 * Les schémas de corps JSON sont stricts (`.strict()`) : un champ inconnu est refusé. Les
 * schémas de chaîne de requête convertissent les nombres et acceptent les listes séparées par
 * des virgules.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  bilingualTextSchema,
  entityRefSchema,
  entityTypeSchema,
  isoDateSchema,
  isoInstantSchema,
  jsonValueSchema,
  localeSchema,
  moduleCodeSchema,
  pageRequestQuerySchema,
  reasonSchema,
  semverSchema,
  sha256HexSchema,
  uuidSchema,
} from '../../common.js';
import { roleCodeSchema } from '../../authz.js';
import { auditActionSchema, auditQuerySchema, AUDIT_EXPORT_FORMATS } from '../../audit.js';
import {
  authEventTypeSchema,
  configChangeStatusSchema,
  deadlineStatusSchema,
  disposalStatusSchema,
  docLanguageSchema,
  documentTypeSchema,
  documentVersionStatusSchema,
  holidayCalendarSchema,
  importBatchStatusSchema,
  importItemStatusSchema,
  taskStatusSchema,
  userStatusSchema,
} from '../../enums.js';
import { packageManifestSchema } from '../../documents.js';
import { RULE_CODE_PATTERN } from '../../deadlines.js';
import { configChangeTargetKindSchema, configKeySchema } from '../../settings.js';
import { countryCodeSchema, referentialKindSchema } from '../../referentials.js';

/** Liste séparée par des virgules dans une chaîne de requête (`a,b,c`). */
export function csvQuery<T extends z.ZodType>(item: T) {
  return z.preprocess(
    (v) => (typeof v === 'string' ? v.split(',').filter((s) => s.length > 0) : v),
    z.array(item),
  );
}

/** Paramètre de chemin `{id}`. */
export const idParamsSchema = z.object({ id: uuidSchema });

/** Corps `{reason}` (motif obligatoire). */
export const reasonBodySchema = z.object({ reason: reasonSchema }).strict();

/** Corps `{reason, signatureId}` (action signée). */
export const signedReasonBodySchema = z
  .object({ reason: reasonSchema, signatureId: uuidSchema })
  .strict();

// ───────────────────────────── Identité, rôles, accès ─────────────────────────────

/** Paramètres de retour OIDC (`/auth/callback`). */
export const authCallbackQuerySchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

/** Réponse de `GET /me`. */
export const meResponseSchema = z
  .object({
    id: uuidSchema,
    email: z.string().email(),
    displayName: z.string(),
    locale: localeSchema,
    status: userStatusSchema,
    isServiceAccount: z.boolean(),
    roles: z.array(roleCodeSchema),
    permissions: z.array(z.string()),
    /** Flags exposés au client (valeurs effectives). */
    flags: z.record(z.string(), z.boolean()),
    esignDeclarationVersion: z.string().optional(),
  })
  .strict();

/** Corps de `PATCH /me`. */
export const patchMeBodySchema = z.object({ locale: localeSchema }).strict();

/** Corps de `POST /me/esign-declaration` (après réauthentification). */
export const esignDeclarationBodySchema = z
  .object({ declarationVersion: z.string().min(1).max(50) })
  .strict();

/** Réponse de `POST /me/esign-declaration`. */
export const esignDeclarationResponseSchema = z.object({ acceptedAt: isoInstantSchema }).strict();

/** Portée optionnelle d'une attribution de rôle. */
export const roleScopeSchema = z
  .object({ module: moduleCodeSchema.optional(), productId: uuidSchema.optional() })
  .strict();

/** Vue d'une attribution de rôle. */
export const roleAssignmentViewSchema = z
  .object({
    id: uuidSchema,
    userId: uuidSchema,
    roleCode: roleCodeSchema,
    scope: roleScopeSchema.optional(),
    validFrom: isoInstantSchema,
    validTo: isoInstantSchema.optional(),
    requestedBy: uuidSchema,
    approvedBy: uuidSchema.optional(),
    /** `pending_approval` tant qu'un rôle privilégié attend sa seconde approbation. */
    state: z.enum(['pending_approval', 'active', 'revoked', 'expired']),
    trainingEvidenceDocumentId: uuidSchema.optional(),
  })
  .strict();

/** Vue d'un utilisateur. */
export const userViewSchema = z
  .object({
    id: uuidSchema,
    email: z.string().email(),
    displayName: z.string(),
    locale: localeSchema,
    status: userStatusSchema,
    isServiceAccount: z.boolean(),
    accessExpiresAt: isoInstantSchema.optional(),
    lastLoginAt: isoInstantSchema.optional(),
    roles: z.array(roleAssignmentViewSchema),
  })
  .strict();

/** Corps de `POST /users` (invitation). */
export const inviteUserBodySchema = z
  .object({
    email: z.string().email(),
    displayName: z.string().trim().min(1).max(200),
    isServiceAccount: z.boolean().optional(),
    /** Obligatoire pour `read_only_auditor` (≤ 30 jours). */
    accessExpiresAt: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /role-assignments`. */
export const roleAssignmentRequestBodySchema = z
  .object({
    userId: uuidSchema,
    roleCode: roleCodeSchema,
    scope: roleScopeSchema.optional(),
    validTo: isoInstantSchema.optional(),
    trainingEvidenceDocumentId: uuidSchema.optional(),
    reason: reasonSchema,
  })
  .strict();

/** Chaîne de requête de `GET /access-report`. */
export const accessReportQuerySchema = z.object({
  asOf: isoInstantSchema.optional(),
  format: z.enum(['pdf', 'csv']).default('csv'),
});

/** Corps de `POST /pii/unmask`. */
export const piiUnmaskBodySchema = z
  .object({
    entity: entityRefSchema,
    paths: z.array(z.string().min(1)).min(1).max(20),
    /** Motif choisi dans la liste paramétrée. */
    reasonCode: z.string().regex(/^[a-z][a-z0-9_]*$/),
    reasonText: z.string().max(1000).optional(),
  })
  .strict();

/** Réponse de `POST /pii/unmask` (valeurs limitées aux chemins demandés, 15 min). */
export const piiUnmaskResponseSchema = z
  .object({ values: z.record(z.string(), z.string().nullable()), expiresAt: isoInstantSchema })
  .strict();

/** Vue d'un événement d'authentification (journal des connexions). */
export const authEventViewSchema = z
  .object({
    id: z.string().regex(/^\d+$/),
    at: isoInstantSchema,
    type: authEventTypeSchema,
    userId: uuidSchema.optional(),
    sessionId: z.string().optional(),
    sessionDurationSec: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Chaîne de requête de `GET /auth-events`. */
export const authEventsQuerySchema = pageRequestQuerySchema.extend({
  userId: uuidSchema.optional(),
  types: csvQuery(authEventTypeSchema).optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

// ───────────────────────────── Audit ─────────────────────────────

/** Chaîne de requête de `GET /audit-events` (filtres `AuditQuery` + pagination). */
export const auditEventsQuerySchema = pageRequestQuerySchema.extend({
  entityModule: moduleCodeSchema.optional(),
  entityType: entityTypeSchema.optional(),
  entityId: uuidSchema.optional(),
  module: moduleCodeSchema.optional(),
  actorId: uuidSchema.optional(),
  actions: csvQuery(auditActionSchema).optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

/** Paramètres de `GET /audit-events/entity/{module}/{type}/{id}`. */
export const auditEntityParamsSchema = z.object({
  module: moduleCodeSchema,
  type: entityTypeSchema,
  id: uuidSchema,
});

/** Corps de `POST /audit-events/exports`. */
export const auditExportBodySchema = z
  .object({ filter: auditQuerySchema, format: z.enum(AUDIT_EXPORT_FORMATS) })
  .strict();

/** Réponse d'une demande d'export asynchrone. */
export const exportAcceptedResponseSchema = z.object({ exportId: uuidSchema }).strict();

/** Corps de `POST /audit-chain/verify`. */
export const auditChainVerifyBodySchema = z
  .object({
    fromSeq: z.string().regex(/^\d+$/).optional(),
    toSeq: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

// ───────────────────────────── Fichiers et documents ─────────────────────────────

/** Taille maximale d'un fichier téléversé, en octets (200 Mo, **à confirmer** M0 §7.2). */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

/** Réponse de `GET /files/{id}/download-url`. */
export const downloadUrlResponseSchema = z
  .object({ url: z.string().url(), expiresAt: isoInstantSchema })
  .strict();

/** Chaîne de requête de `GET /documents`. */
export const documentsQuerySchema = pageRequestQuerySchema.extend({
  entityModule: moduleCodeSchema.optional(),
  entityType: entityTypeSchema.optional(),
  entityId: uuidSchema.optional(),
  type: csvQuery(documentTypeSchema).optional(),
  status: csvQuery(documentVersionStatusSchema).optional(),
  /** Langue du document (demande `2026-11-29-m0-documents-ui` §4). */
  language: docLanguageSchema.optional(),
  /** Recherche dans le numéro et le titre (sans distinction de casse). */
  q: z.string().trim().min(1).max(200).optional(),
});

/** Corps de `PUT /document-versions/{id}/content`. */
export const updateContentBodySchema = z
  .object({ tiptapJson: jsonValueSchema, revision: z.number().int().nonnegative() })
  .strict();

/** Réponse de `PUT /document-versions/{id}/content`. */
export const revisionResponseSchema = z
  .object({ revision: z.number().int().nonnegative() })
  .strict();

/** Corps de `POST /documents/{id}/versions`. */
export const newVersionBodySchema = z
  .object({ kind: z.enum(['minor', 'major']), changeReason: reasonSchema })
  .strict();

/** Corps de `POST /document-versions/{id}/mark-submitted` (compte de service M6). */
export const markSubmittedBodySchema = z
  .object({ submissionId: uuidSchema, signatureId: uuidSchema })
  .strict();

/** Chaîne de requête de `GET /document-versions/compare`. */
export const compareQuerySchema = z.object({ from: uuidSchema, to: uuidSchema });

/** Corps de `POST /documents/{id}/links`. */
export const linkBodySchema = z
  .object({ entity: entityRefSchema, role: z.enum(['subject', 'evidence', 'reference']) })
  .strict();

/** Corps de `DELETE /documents/{id}/links`. */
export const unlinkBodySchema = z
  .object({ entity: entityRefSchema, reason: reasonSchema })
  .strict();

/** Corps de création ou de modification d'un commentaire. */
export const commentBodySchema = z
  .object({
    threadId: uuidSchema.optional(),
    /** Identifiant de la marque TipTap. */
    anchorId: z.string().max(100).optional(),
    /** Aucune PII patient (avertissement à l'écran). */
    body: z.string().trim().min(1).max(10000),
    resolved: z.boolean().optional(),
  })
  .strict();

/** Vue d'un commentaire. */
export const commentViewSchema = z
  .object({
    id: uuidSchema,
    documentVersionId: uuidSchema,
    threadId: uuidSchema,
    anchorId: z.string().optional(),
    authorId: uuidSchema,
    body: z.string(),
    createdAt: isoInstantSchema,
    resolvedAt: isoInstantSchema.optional(),
    resolvedBy: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /document-versions/{id}/exports`. */
export const versionExportBodySchema = z
  .object({ format: z.enum(['docx', 'pdfa']), language: localeSchema.optional() })
  .strict();

/** Réponse de `POST /packages`. */
export const packageResponseSchema = z
  .object({ fileId: uuidSchema, sha256: sha256HexSchema, manifest: packageManifestSchema })
  .strict();

/** Vue d'un gabarit. */
export const templateViewSchema = z
  .object({
    documentId: uuidSchema,
    number: z.string(),
    title: z.string(),
    module: moduleCodeSchema,
    language: docLanguageSchema,
    targetDocumentType: documentTypeSchema.optional(),
    status: documentVersionStatusSchema,
  })
  .strict();

/** Chaîne de requête de `GET /merge-fields`. */
export const mergeFieldsQuerySchema = z.object({ namespace: z.string().min(1).optional() });

/** Champ fusionné disponible. */
export const mergeFieldViewSchema = z
  .object({
    namespace: z.string(),
    key: z.string(),
    labelKey: z.string(),
    type: z.enum(['text', 'date', 'number', 'list']),
    pii: z.boolean(),
  })
  .strict();

/** Portée d'un gel juridique. */
export const legalHoldScopeSchema = z
  .object({
    documentIds: z.array(uuidSchema).min(1).optional(),
    entity: entityRefSchema.optional(),
  })
  .strict()
  .refine((s) => s.documentIds !== undefined || s.entity !== undefined, {
    message: 'documentIds ou entity requis',
  });

/** Corps de `POST /legal-holds`. */
export const legalHoldBodySchema = z
  .object({ scope: legalHoldScopeSchema, reason: reasonSchema })
  .strict();

/** Vue d'un gel juridique. */
export const legalHoldViewSchema = z
  .object({
    id: uuidSchema,
    reason: z.string(),
    scope: legalHoldScopeSchema,
    placedBy: uuidSchema,
    placedAt: isoInstantSchema,
    releasedBy: uuidSchema.optional(),
    releasedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /disposals`. */
export const disposalBodySchema = z
  .object({ documentIds: z.array(uuidSchema).min(1), justification: reasonSchema })
  .strict();

/** Corps d'une action signée sur une demande de destruction (`approve`, `execute`). */
export const signatureRefBodySchema = z.object({ signatureId: uuidSchema }).strict();

/** Vue d'une demande de destruction. */
export const disposalViewSchema = z
  .object({
    id: uuidSchema,
    number: z.string(),
    status: disposalStatusSchema,
    documentIds: z.array(uuidSchema),
    justification: z.string(),
    requestedBy: uuidSchema,
    executedAt: isoInstantSchema.optional(),
    certificateDocumentId: uuidSchema.optional(),
    createdAt: isoInstantSchema,
  })
  .strict();

/** Corps de `POST /imports`. */
export const createImportBodySchema = z
  .object({
    sourceDescription: z.string().trim().min(1).max(2000),
    procedureDocumentId: uuidSchema.optional(),
  })
  .strict();

/** Réponse de `POST /imports`. */
export const importBatchCreatedSchema = z
  .object({ batchId: uuidSchema, number: z.string() })
  .strict();

/** Corps de `POST /imports/{id}/files`. */
export const importAddFilesBodySchema = z
  .object({ fileIds: z.array(uuidSchema).min(1).max(1000) })
  .strict();

/** Vue d'un lot d'import. */
export const importBatchViewSchema = z
  .object({
    id: uuidSchema,
    number: z.string(),
    sourceDescription: z.string(),
    status: importBatchStatusSchema,
    counts: z.partialRecord(importItemStatusSchema, z.number().int().nonnegative()),
    transferRecordDocumentId: uuidSchema.optional(),
    createdAt: isoInstantSchema,
    completedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue d'un item d'import (le nom de fichier d'origine peut contenir une PII : masqué au besoin). */
export const importItemViewSchema = z
  .object({
    id: uuidSchema,
    batchId: uuidSchema,
    parentItemId: uuidSchema.optional(),
    originalFilename: z.string(),
    fileId: uuidSchema,
    sha256: sha256HexSchema,
    mime: z.string(),
    status: importItemStatusSchema,
    ocrApplied: z.boolean(),
    ocrConfidence: z.number().min(0).max(1).optional(),
    detectedLanguage: docLanguageSchema.optional(),
    piiSuspected: z.boolean(),
    duplicateOfItemId: uuidSchema.optional(),
    suggestions: z
      .array(
        z
          .object({
            kind: z.string(),
            value: z.string(),
            refId: uuidSchema.optional(),
            confidence: z.number(),
          })
          .strict(),
      )
      .optional(),
    confirmedDocumentId: uuidSchema.optional(),
  })
  .strict();

/** Réponse de `POST /imports/{id}/close`. */
export const importCloseResponseSchema = z
  .object({ transferRecordDocumentId: uuidSchema })
  .strict();

// ───────────────────────────── Recherche ─────────────────────────────

/** Chaîne de requête de `GET /search` (`SearchQuery`). */
export const searchQueryStringSchema = pageRequestQuerySchema.extend({
  q: z.string().max(1000).optional(),
  language: z.enum(['fr', 'en', 'auto']).optional(),
  modules: csvQuery(moduleCodeSchema).optional(),
  types: csvQuery(z.string()).optional(),
  productIds: csvQuery(uuidSchema).optional(),
  dins: csvQuery(z.string().regex(/^[0-9]{8}$/)).optional(),
  status: csvQuery(z.string()).optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
  sort: z.enum(['relevance', 'date_desc', 'date_asc']).optional(),
});

/** Facettes d'une recherche. */
export const searchFacetsSchema = z.record(
  z.string(),
  z.array(z.object({ value: z.string(), count: z.number().int().nonnegative() }).strict()),
);

// ───────────────────────────── Échéances, tâches, notifications ─────────────────────────────

/** Chaîne de requête de `GET /deadlines`. */
export const deadlinesQuerySchema = pageRequestQuerySchema.extend({
  status: csvQuery(deadlineStatusSchema).optional(),
  dueBefore: isoInstantSchema.optional(),
  module: moduleCodeSchema.optional(),
  ownerUserId: uuidSchema.optional(),
  /** Code de la règle (ex. `CORE_SIGNATURE_STEP`). */
  rule: z
    .string()
    .regex(/^(CORE|M[1-8])_[A-Z0-9_]+$/)
    .optional(),
  /** Entité de l'échéance (ex. `signature_step` et son identifiant). */
  entityType: entityTypeSchema.optional(),
  entityId: uuidSchema.optional(),
});

/** Corps de `POST /deadlines/{id}/waive`. */
export const waiveBodySchema = z
  .object({ justification: reasonSchema, signatureId: uuidSchema })
  .strict();

/** Corps de `POST /deadline-rules/preview`. */
export const deadlinePreviewBodySchema = z
  .object({
    rule: z.string().regex(RULE_CODE_PATTERN),
    day0: isoDateSchema,
    day0At: isoInstantSchema.optional(),
    dueAt: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /holidays` (appliqué par `ConfigChangeRequest`). */
export const holidayBodySchema = z
  .object({
    calendar: holidayCalendarSchema,
    date: isoDateSchema,
    nameFr: z.string().min(1),
    nameEn: z.string().min(1),
    sourceUrl: z.string().url(),
  })
  .strict();

/** Jour férié. */
export const holidayViewSchema = z
  .object({
    id: uuidSchema,
    calendar: holidayCalendarSchema,
    date: isoDateSchema,
    nameFr: z.string(),
    nameEn: z.string(),
    sourceUrl: z.string(),
    approvedBy: uuidSchema.optional(),
  })
  .strict();

/** Chaîne de requête de `GET /holidays`. */
export const holidaysQuerySchema = z.object({
  calendar: holidayCalendarSchema.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

/** Réponse d'une demande soumise à `ConfigChangeRequest`. */
export const changeRequestCreatedSchema = z.object({ changeRequestId: uuidSchema }).strict();

/** Chaîne de requête de `GET /tasks/my`. */
export const tasksQuerySchema = pageRequestQuerySchema.extend({
  includeRoleQueues: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  status: csvQuery(taskStatusSchema).optional(),
  module: moduleCodeSchema.optional(),
});

/** Corps des actions sur une tâche (`claim`, `assign`, `block`, `complete`, `cancel`). */
export const taskActionBodySchema = z
  .object({
    outcome: z.string().max(200).optional(),
    reason: reasonSchema.optional(),
    to: z
      .object({ userId: uuidSchema.optional(), role: z.string().optional() })
      .strict()
      .optional(),
  })
  .strict();

/** Élément de la boîte de réception. */
export const inboxItemSchema = z
  .object({
    id: uuidSchema,
    template: z.string(),
    rendered: z.string(),
    entity: entityRefSchema.optional(),
    createdAt: isoInstantSchema,
    readAt: isoInstantSchema.optional(),
  })
  .strict();

/** Corps de `POST /notifications/read`. */
export const notificationsReadBodySchema = z
  .object({ ids: z.array(uuidSchema).min(1).max(500) })
  .strict();

/** Préférence de notification (par gabarit). */
export const notificationPreferenceSchema = z
  .object({
    templateCode: z.string().min(1),
    emailEnabled: z.boolean(),
    digest: z.enum(['immediate', 'daily']),
  })
  .strict();

/** Corps et réponse de `/notification-preferences`. */
export const notificationPreferencesSchema = z
  .object({ items: z.array(notificationPreferenceSchema) })
  .strict();

/** Réponse de `GET /dashboard`. */
export const dashboardResponseSchema = z
  .object({
    widgets: z.array(
      z
        .object({
          key: z.string(),
          module: moduleCodeSchema,
          componentKey: z.string(),
          counters: z.record(z.string(), z.number()).optional(),
        })
        .strict(),
    ),
  })
  .strict();

// ───────────────────────────── Référentiels, configuration, système ─────────────────────────────

/** Paramètres de `/referentials/{kind}`. */
export const referentialKindParamsSchema = z.object({ kind: referentialKindSchema });

/** Paramètres de `/referentials/{kind}/{id}`. */
export const referentialItemParamsSchema = z.object({
  kind: referentialKindSchema,
  id: uuidSchema,
});

/**
 * Corps d'écriture d'un référentiel : `data` est validé par `referentialUpsertSchemas[kind]` ;
 * `reason` est obligatoire pour une modification.
 */
export const referentialWriteBodySchema = z
  .object({ data: z.record(z.string(), jsonValueSchema), reason: reasonSchema.optional() })
  .strict();

/** Vue d'une demande de changement de configuration. */
export const configChangeViewSchema = z
  .object({
    id: uuidSchema,
    target: z.object({ kind: configChangeTargetKindSchema, key: configKeySchema }).strict(),
    proposed: jsonValueSchema,
    current: jsonValueSchema.optional(),
    reason: z.string(),
    status: configChangeStatusSchema,
    proposedBy: uuidSchema,
    approvedBy: uuidSchema.optional(),
    appliedAt: isoInstantSchema.optional(),
    createdAt: isoInstantSchema,
  })
  .strict();

/** Réponse de `GET /settings`. */
export const settingsResponseSchema = z.record(z.string(), jsonValueSchema);

/** Flag exposé par `GET /feature-flags`. */
export const featureFlagViewSchema = z
  .object({
    key: z.string(),
    enabled: z.boolean(),
    prudentDefault: jsonValueSchema,
    ownerModule: moduleCodeSchema,
    descriptionKey: z.string(),
    version: z.number().int().positive(),
  })
  .strict();

/** Réponse de `GET /system/info` (inventaire, REQ-M0-003). */
export const systemInfoResponseSchema = z
  .object({
    application: z.object({ version: z.string(), commitSha: z.string().optional() }).strict(),
    contractsVersion: semverSchema,
    components: z.array(z.object({ name: z.string(), version: z.string() }).strict()),
    migrations: z.array(z.string()),
    configHash: sha256HexSchema,
    dataRegion: z.string(),
    lastRestoreTestAt: isoInstantSchema.optional(),
    validatedRelease: z.string().optional(),
  })
  .strict();

/** Corps de `POST /inspection-sessions`. */
export const inspectionSessionBodySchema = z
  .object({
    authority: z.string().trim().min(1).max(200),
    inspectorUserIds: z.array(uuidSchema).min(1),
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
  })
  .strict()
  .refine((b) => b.endsAt > b.startsAt, {
    message: 'endsAt doit suivre startsAt',
    path: ['endsAt'],
  });

/** Corps de `POST /inspection-sessions/{id}/items` (élément remis à l'inspecteur). */
export const inspectionItemBodySchema = z
  .object({ documentVersionId: uuidSchema.optional(), exportId: uuidSchema.optional() })
  .strict()
  .refine((b) => (b.documentVersionId === undefined) !== (b.exportId === undefined), {
    message: 'documentVersionId ou exportId (un seul)',
  });

/** Vue d'une session d'inspection. */
export const inspectionSessionViewSchema = z
  .object({
    id: uuidSchema,
    authority: z.string(),
    inspectorUserIds: z.array(uuidSchema),
    openedBy: uuidSchema,
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
    itemsProvided: z.array(
      z
        .object({
          documentVersionId: uuidSchema.optional(),
          exportId: uuidSchema.optional(),
          at: isoInstantSchema,
          by: uuidSchema,
        })
        .strict(),
    ),
    closedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue d'une autorisation de communication hors Québec. */
export const dataTransferAuthorizationViewSchema = z
  .object({
    id: uuidSchema,
    organizationId: uuidSchema,
    destinationCountry: countryCodeSchema,
    destinationProvince: z.string().optional(),
    purpose: z.string(),
    efvpDocumentId: uuidSchema,
    agreementDocumentId: uuidSchema,
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
    approvedBy: uuidSchema,
    createdAt: isoInstantSchema,
  })
  .strict();

/** Réponse de `GET /privacy-notice` (titre et coordonnées du responsable, REQ-M0-053). */
export const privacyNoticeResponseSchema = z
  .object({ title: bilingualTextSchema, publicContact: z.string() })
  .strict();

/** Réponse des sondes `/health/live` et `/health/ready`. */
export const healthResponseSchema = z
  .object({
    status: z.enum(['ok', 'degraded', 'down']),
    checks: z.record(z.string(), z.enum(['ok', 'degraded', 'down'])).optional(),
  })
  .strict();
