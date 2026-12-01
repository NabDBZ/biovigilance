/**
 * Schémas Zod des entrées et sorties REST de M6 (`/api/v1/m6/...`, `M6_soumissions.md` §7).
 *
 * Les corps JSON sont stricts (`.strict()`) : un champ inconnu est refusé. Les fichiers
 * (XML REP, accusés, preuves) sont d'abord téléversés par `POST /api/v1/m0/files` ; M6 ne reçoit
 * que leur référence `{fileId, sha256}` (contrôle d'intégrité, REQ-M6-037). Aucun contenu E2B
 * ni donnée de patient ne transite par ces schémas.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '../common.js';
import { z } from 'zod';
import {
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import {
  submissionAuthoritySchema,
  submissionChannelSchema,
  submissionStatusSchema,
} from '../enums.js';
import { esignProofSchema, signatureChallengeSchema } from '../esign.js';
import { submissionRecordSchema } from '../submissions.js';
import { csvQuery } from '../api/m0/schemas.js';
import {
  M6_DOSSIER_CODE_PATTERN,
  isChannelAllowedForAuthority,
  m6AckMatchMethodSchema,
  m6AckTypeSchema,
  m6ArchiveFormatSchema,
  m6CertificatePurposeSchema,
  m6CertificateStatusSchema,
  m6ChannelHealthStatusSchema,
  m6ContactRoleSchema,
  m6DeliveryModeSchema,
  m6DirectModeGateConditionSchema,
  m6DossierFormatSchema,
  m6DossierIdRequestStatusSchema,
  m6DossierKindSchema,
  m6DossierStatusSchema,
  m6E2bAckCodeSchema,
  m6EnrollmentKindSchema,
  m6EnrollmentStatusSchema,
  m6EnvironmentSchema,
  m6OutageSourceSchema,
  m6PackageStatusSchema,
  m6ProofKindSchema,
  m6ReconciliationAnomalyCodeSchema,
  m6RepTemplateKindSchema,
  m6RulesetCodeSchema,
  m6SeveritySchema,
  m6SubmissionSourceModuleSchema,
  m6TransmissionStatusSchema,
} from './enums.js';

// ───────────────────────────── Communs ─────────────────────────────

/** Paramètre de chemin `{id}`. */
export const m6IdParamsSchema = z.object({ id: uuidSchema });

/** Corps `{reason}` (motif obligatoire, audité). */
export const m6ReasonBodySchema = z.object({ reason: reasonSchema }).strict();

/** Référence à un fichier déjà téléversé dans M0 (`POST /api/v1/m0/files`). */
export const m6FileRefSchema = z.object({ fileId: uuidSchema, sha256: sha256HexSchema }).strict();
/** Référence à un fichier téléversé. */
export type M6FileRef = z.infer<typeof m6FileRefSchema>;

/** Numéro de dossier de Santé Canada (§5 ; préfixe eCTD `e` à confirmer). */
export const m6DossierCodeSchema = z
  .string()
  .regex(M6_DOSSIER_CODE_PATTERN, 'numéro de dossier attendu (ex. p123456, f1234567)');

/** Séquence eCTD `nnnn`. */
export const m6SequenceSchema = z.string().regex(/^\d{4}$/, 'séquence eCTD nnnn attendue');

/**
 * Référence métier d'idempotence (`sourceRef`) : identifiant technique du module source
 * (ex. `icsr-message:<uuid>`, `recall:BIO-RCL-2027-000012:frm0356`), **jamais** un texte libre
 * pouvant contenir une PII.
 */
export const m6SourceRefSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/#-]*$/, 'référence technique attendue (sans espace)');

/** Mois `AAAA-MM`. */
export const m6MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/**
 * État de la barrière du mode direct (§11.1) pour un canal : `allowed` n'est vrai que si
 * aucune condition ne manque. Exposé dans chaque réponse qui fixe un mode de remise.
 */
export const m6DirectModeGateSchema = z
  .object({
    allowed: z.boolean(),
    missing: z.array(m6DirectModeGateConditionSchema),
  })
  .strict()
  .refine((g) => g.allowed === (g.missing.length === 0), {
    message: '`allowed` vrai si et seulement si aucune condition ne manque',
    path: ['allowed'],
  });
/** État de la barrière du mode direct. */
export type M6DirectModeGate = z.infer<typeof m6DirectModeGateSchema>;

// ───────────────────────────── Profil et contacts ─────────────────────────────

/**
 * Contact réglementaire. `fullName`, `email`, `phone`, `fax` sont des renseignements personnels
 * (professionnels, Loi 25) : accès restreint, masqués pour `read_only_auditor`, exclus des
 * journaux applicatifs et des événements.
 */
export const m6ContactViewSchema = z
  .object({
    id: uuidSchema,
    companyProfileId: uuidSchema,
    personId: uuidSchema.optional(),
    role: m6ContactRoleSchema,
    authority: submissionAuthoritySchema.optional(),
    fullName: z.string().min(1).max(200),
    email: z.string().email(),
    phone: z.string().max(50).optional(),
    fax: z.string().max(50).optional(),
    validFrom: isoInstantSchema,
    validTo: isoInstantSchema.optional(),
    /** Vrai si les coordonnées sont masquées pour le lecteur. */
    masked: z.boolean(),
  })
  .strict();
/** Contact réglementaire. */
export type M6ContactView = z.infer<typeof m6ContactViewSchema>;

/** Profil de l'entreprise (`GET /company-profile`). */
export const m6CompanyProfileViewSchema = z
  .object({
    id: uuidSchema,
    organizationId: uuidSchema,
    /** Numéro de compagnie REP (format à confirmer, QO M6 §15-4). */
    hcCompanyId: z.string().min(1).max(50).optional(),
    repCoDocumentVersionId: uuidSchema.optional(),
    repCoLastSentAt: isoInstantSchema.optional(),
    createdAt: isoInstantSchema,
    updatedAt: isoInstantSchema,
    contacts: z.array(m6ContactViewSchema),
  })
  .strict();
/** Profil de l'entreprise. */
export type M6CompanyProfileView = z.infer<typeof m6CompanyProfileViewSchema>;

/** Corps de `PUT /company-profile`. */
export const m6UpdateCompanyProfileBodySchema = z
  .object({
    hcCompanyId: z.string().min(1).max(50).optional(),
    repCoDocumentVersionId: uuidSchema.optional(),
    reason: reasonSchema,
  })
  .strict();

const contactFields = {
  personId: uuidSchema.optional(),
  role: m6ContactRoleSchema,
  authority: submissionAuthoritySchema.optional(),
  fullName: z.string().trim().min(1).max(200),
  email: z.string().email(),
  phone: z.string().max(50).optional(),
  fax: z.string().max(50).optional(),
  validFrom: isoInstantSchema,
  validTo: isoInstantSchema.optional(),
};

/** Corps de `POST /company-profile/contacts`. */
export const m6CreateContactBodySchema = z
  .object({ ...contactFields, reason: reasonSchema })
  .strict();

/** Corps de `PATCH /company-profile/contacts/{id}` (au moins un champ modifié). */
export const m6UpdateContactBodySchema = partialNoDefaults(z.object(contactFields))
  .extend({ reason: reasonSchema })
  .strict()
  .refine((b) => Object.keys(b).some((k) => k !== 'reason'), {
    message: 'au moins un champ à modifier',
  });

// ───────────────────────────── Dossiers ─────────────────────────────

/** Vue d'un dossier (`M6Dossier`). */
export const m6DossierViewSchema = z
  .object({
    id: uuidSchema,
    dossierCode: m6DossierCodeSchema,
    format: m6DossierFormatSchema,
    kind: m6DossierKindSchema,
    productId: uuidSchema.optional(),
    lastSequence: z.number().int().nonnegative().optional(),
    nextSequence: z.number().int().nonnegative().optional(),
    convertedFromId: uuidSchema.optional(),
    status: m6DossierStatusSchema,
    createdAt: isoInstantSchema,
    /** Transaction en vol (au plus une par dossier, REQ-M6-010). */
    inFlightTransmissionId: uuidSchema.optional(),
  })
  .strict();
/** Vue d'un dossier. */
export type M6DossierView = z.infer<typeof m6DossierViewSchema>;

/** Corps de `POST /dossiers`. */
export const m6CreateDossierBodySchema = z
  .object({
    dossierCode: m6DossierCodeSchema,
    format: m6DossierFormatSchema,
    kind: m6DossierKindSchema,
    productId: uuidSchema.optional(),
    /** Conversion non-eCTD → eCTD (REQ-M6-016). */
    convertedFromId: uuidSchema.optional(),
    reason: reasonSchema,
  })
  .strict();

/** Filtres de `GET /dossiers`. */
export const m6ListDossiersQuerySchema = pageRequestQuerySchema.extend({
  productId: uuidSchema.optional(),
  status: csvQuery(m6DossierStatusSchema).optional(),
  format: m6DossierFormatSchema.optional(),
  dossierCode: m6DossierCodeSchema.optional(),
});

/** Vue d'une demande de numéro de dossier (`M6DossierIdRequest`). */
export const m6DossierIdRequestViewSchema = z
  .object({
    id: uuidSchema,
    productId: uuidSchema.optional(),
    plannedFilingDate: isoDateSchema,
    requestDocVersionId: uuidSchema.optional(),
    sentSubmissionId: uuidSchema.optional(),
    assignedDossierId: uuidSchema.optional(),
    status: m6DossierIdRequestStatusSchema,
    createdAt: isoInstantSchema,
  })
  .strict();

/** Vue d'une demande de numéro de dossier. */
export type M6DossierIdRequestView = z.infer<typeof m6DossierIdRequestViewSchema>;

/** Corps de `POST /dossier-id-requests` (≤ 8 semaines avant le dépôt, REQ-M6-016). */
export const m6CreateDossierIdRequestBodySchema = z
  .object({ productId: uuidSchema.optional(), plannedFilingDate: isoDateSchema })
  .strict();

/** Réponse de `POST /dossier-id-requests` : la demande, la tâche et l'échéance `M6_DOSSIER_ID_WINDOW`. */
export const m6CreateDossierIdRequestResponseSchema = z
  .object({
    request: m6DossierIdRequestViewSchema,
    taskId: uuidSchema,
    deadlineId: uuidSchema,
  })
  .strict();

// ───────────────────────────── Paquets ─────────────────────────────

/** Fichier d'un paquet (`M6PackageFile`). */
export const m6PackageFileViewSchema = z
  .object({
    id: uuidSchema,
    /** Chemin relatif, nom compris, ≤ 200 caractères (REQ-M6-013, REQ-M6-017). */
    relativePath: z.string().min(1).max(200),
    /** Nom de fichier ≤ 64 caractères (non-eCTD, REQ-M6-017). */
    fileName: z.string().min(1).max(64),
    bytes: z.number().int().nonnegative(),
    sha256: sha256HexSchema,
    md5: z.string().regex(/^[0-9a-f]{32}$/),
    mime: z.string().min(1).max(200),
    sourceDocumentVersionId: uuidSchema.optional(),
    sourceAttachmentId: uuidSchema.optional(),
    pdfVersion: z.string().max(10).optional(),
    pageCount: z.number().int().nonnegative().optional(),
    hasBookmarks: z.boolean().optional(),
    isSearchable: z.boolean().optional(),
  })
  .strict();

/** Résumé d'un paquet (`M6SubmissionPackage`). */
export const m6PackageSummarySchema = z
  .object({
    id: uuidSchema,
    submissionId: uuidSchema,
    packageVersion: z.number().int().positive(),
    status: m6PackageStatusSchema,
    /** Absent tant que le dossier n'est pas rattaché (tâche « Demander un numéro de dossier »). */
    dossierId: uuidSchema.optional(),
    format: m6DossierFormatSchema.optional(),
    sequence: m6SequenceSchema.optional(),
    archiveSha256: sha256HexSchema.optional(),
    totalBytes: z.number().int().nonnegative(),
    fileCount: z.number().int().nonnegative(),
    signatureId: uuidSchema.optional(),
    lockedAt: isoInstantSchema.optional(),
    createdAt: isoInstantSchema,
  })
  .strict();
/** Résumé d'un paquet. */
export type M6PackageSummary = z.infer<typeof m6PackageSummarySchema>;

/** Constat de validation (`M6ValidationFinding`). */
export const m6ValidationFindingViewSchema = z
  .object({
    id: uuidSchema,
    runId: uuidSchema,
    /** Ex. `NONECTD-A03b`, `PDF-B24`, `BV-SEQ-01`. */
    ruleCode: z.string().regex(/^[A-Z][A-Z0-9]*-[A-Za-z0-9-]+$/),
    severity: m6SeveritySchema,
    filePath: z.string().max(200).optional(),
    messageKey: z.string().min(1),
    /** Paramètres du message (codes, nombres, chemins ; jamais de PII). */
    messageParams: z.record(z.string(), z.union([z.string().max(300), z.number()])).optional(),
    acceptedById: uuidSchema.optional(),
    acceptedReason: z.string().max(2000).optional(),
  })
  .strict();

/** Exécution d'un jeu de règles (`M6ValidationRun`). */
export const m6ValidationRunViewSchema = z
  .object({
    id: uuidSchema,
    packageId: uuidSchema,
    rulesetCode: m6RulesetCodeSchema,
    /** Ex. `5.3` (non-eCTD). */
    rulesetVersion: z.string().min(1).max(20),
    startedAt: isoInstantSchema,
    finishedAt: isoInstantSchema.optional(),
    errorCount: z.number().int().nonnegative(),
    warningCount: z.number().int().nonnegative(),
    result: z.enum(['pass', 'fail']),
    reportDocumentVersionId: uuidSchema.optional(),
    findings: z.array(m6ValidationFindingViewSchema),
  })
  .strict();

/** Vue détaillée d'un paquet. */
export const m6PackageViewSchema = m6PackageSummarySchema
  .extend({
    topLevelFolder: z.string().min(1).max(200).optional(),
    regulatoryActivityType: z.string().max(100).optional(),
    transactionDescription: z.string().max(500).optional(),
    repTemplateVersion: z.string().max(50).optional(),
    manifestDocumentVersionId: uuidSchema.optional(),
    files: z.array(m6PackageFileViewSchema),
    latestValidationRuns: z.array(m6ValidationRunViewSchema),
  })
  .strict();
/** Vue détaillée d'un paquet. */
export type M6PackageView = z.infer<typeof m6PackageViewSchema>;

/** Corps de `POST /packages/{id}/rep-xml` : XML RT ou PI produit par le modèle REP. */
export const m6ImportRepXmlBodySchema = z
  .object({
    kind: m6RepTemplateKindSchema,
    file: m6FileRefSchema,
    /** Nom du fichier tel que produit par le modèle (RT : `rt-*.xml`, REQ-M6-015). */
    fileName: z
      .string()
      .regex(/^[A-Za-z0-9._-]{1,64}$/)
      .optional(),
  })
  .strict();

/** Analyse d'un XML REP (règles I06, I09, I10, I11). */
export const m6RepXmlAnalysisSchema = z
  .object({
    packageId: uuidSchema,
    kind: m6RepTemplateKindSchema,
    /** `software_version` lue (I11). */
    templateVersion: z.string().max(50).optional(),
    templateVersionAccepted: z.boolean(),
    dossierCode: m6DossierCodeSchema.optional(),
    companyId: z.string().max(50).optional(),
    productName: z.string().max(500).optional(),
    regulatoryActivityType: z.string().max(100).optional(),
    transactionDescription: z.string().max(500).optional(),
    findings: z.array(m6ValidationFindingViewSchema),
  })
  .strict();

/** Corps de `POST /packages/{id}/ectd-sequence` : ZIP d'une séquence produite par un outil externe. */
export const m6ImportEctdSequenceBodySchema = z.object({ file: m6FileRefSchema }).strict();

/** Corps de `POST /packages/{id}/assemble`. */
export const m6AssemblePackageBodySchema = z
  .object({ format: m6DossierFormatSchema, sequence: m6SequenceSchema.optional() })
  .strict()
  .refine((b) => b.format === 'ectd' || b.sequence === undefined, {
    message: 'pas de dossier de séquence en non-eCTD (C05)',
    path: ['sequence'],
  });

/** Réponse de `POST /packages/{id}/validate`. */
export const m6ValidatePackageResponseSchema = z
  .object({
    package: m6PackageSummarySchema,
    runs: z.array(m6ValidationRunViewSchema).min(1),
  })
  .strict();

/** Paramètres de `POST /packages/{id}/findings/{findingId}/accept`. */
export const m6FindingParamsSchema = z.object({ id: uuidSchema, findingId: uuidSchema });

/**
 * Corps de `POST /packages/{id}/sign` : signature `submitted` du manifeste (`@biovigil/esign`) ;
 * l'instantané est calculé côté serveur. Une seule signature `submitted` par `Submission`
 * (INT-04).
 */
export const m6SignPackageBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Chaîne de requête de `GET /packages/{id}/download` (téléchargement audité `export`). */
export const m6DownloadPackageQuerySchema = z.object({ format: m6ArchiveFormatSchema });

// ───────────────────────────── Soumissions (INT-02) ─────────────────────────────

/**
 * Corps de `POST /api/v1/m6/submissions` (INT-02) : appel **synchrone**, par un compte de
 * service du module source (ou `regulatory_affairs` pour `sourceModule = m6`), **idempotent
 * sur `sourceModule` + `sourceRef`** : un second appel au contenu identique renvoie la même
 * `Submission` (`200`, `replayed: true`) ; un contenu différent est refusé
 * (`IDEMPOTENCY_CONFLICT`, `409`).
 *
 * - `deadlineId` : échéance amont (`Deadline`) dont le module source est propriétaire ; M6 en
 *   tire `M6_CUTOFF_RISK` et le module source la marque `met` à `submission.receipt.confirmed`
 *   (INT-03). Obligatoire dès qu'une échéance réglementaire existe.
 * - `documentVersionIds` : versions de documents signées (M0 `documents`), sans doublon.
 * - `channelHint` : canal souhaité (énumération socle), contrôlé contre l'autorité ; M6 retient le
 *   canal effectif selon `M6ChannelConfig`.
 * - `icsrMessageId` + `submittedSignatureId` : E2B seulement (M1 → `HC_CV`) ; la signature
 *   `submitted` du `pv_head` dans M1 vaut pour la `Submission` (INT-04).
 */
export const m6CreateSubmissionBodySchema = z
  .object({
    sourceModule: m6SubmissionSourceModuleSchema,
    sourceRef: m6SourceRefSchema,
    /** Entité amont (lien profond, traçabilité). */
    sourceEntity: entityRefSchema.optional(),
    authority: submissionAuthoritySchema,
    channelHint: submissionChannelSchema.optional(),
    documentVersionIds: z.array(uuidSchema).min(1).max(500),
    dossierId: uuidSchema.optional(),
    deadlineId: uuidSchema.optional(),
    icsrMessageId: uuidSchema.optional(),
    submittedSignatureId: uuidSchema.optional(),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (new Set(b.documentVersionIds).size !== b.documentVersionIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['documentVersionIds'],
        message: 'versions de documents en double',
      });
    }
    if (b.channelHint && !isChannelAllowedForAuthority(b.authority, b.channelHint)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['channelHint'],
        message: `canal ${b.channelHint} non permis pour ${b.authority}`,
      });
    }
    const e2b = b.icsrMessageId !== undefined || b.submittedSignatureId !== undefined;
    if (e2b && (b.sourceModule !== 'm1' || b.authority !== 'HC_CV')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['submittedSignatureId'],
        message: 'icsrMessageId et submittedSignatureId : E2B seulement (m1 → HC_CV, INT-04)',
      });
    }
    if (e2b && (b.icsrMessageId === undefined || b.submittedSignatureId === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['icsrMessageId'],
        message: 'icsrMessageId et submittedSignatureId vont ensemble',
      });
    }
  });
/** Corps de `POST /api/v1/m6/submissions`. */
export type M6CreateSubmissionBody = z.infer<typeof m6CreateSubmissionBodySchema>;

/** Vue d'une `Submission` (entité commune) enrichie par M6. */
export const m6SubmissionViewSchema = submissionRecordSchema
  .extend({
    sourceEntity: entityRefSchema.optional(),
    icsrMessageId: uuidSchema.optional(),
    submittedSignatureId: uuidSchema.optional(),
    /** Mode de remise effectif (`package` tant que la barrière §11.1 n'est pas levée). */
    deliveryMode: m6DeliveryModeSchema,
    currentPackageId: uuidSchema.optional(),
    latestTransmissionId: uuidSchema.optional(),
    latestTransmissionStatus: m6TransmissionStatusSchema.optional(),
    createdAt: isoInstantSchema,
    updatedAt: isoInstantSchema,
  })
  .strict();
/** Vue d'une soumission. */
export type M6SubmissionView = z.infer<typeof m6SubmissionViewSchema>;

/**
 * Réponse de `POST /api/v1/m6/submissions` (`201` à la création, `200` à la relecture
 * idempotente). `deliveryMode` vaut `package` (paquet à télécharger) tant que la barrière du
 * mode direct n'est pas levée : `directModeGate.missing` dit pourquoi. Aucune transmission
 * n'est lancée par cet appel.
 */
export const m6CreateSubmissionResponseSchema = z
  .object({
    submission: m6SubmissionViewSchema,
    package: m6PackageSummarySchema,
    deliveryMode: m6DeliveryModeSchema,
    directModeGate: m6DirectModeGateSchema,
    /** Échéance `M6_CUTOFF_RISK` planifiée à partir de `deadlineId`. */
    cutoffDeadlineId: uuidSchema.optional(),
    /** Tâche « Demander un numéro de dossier » créée si aucun dossier n'est rattaché. */
    dossierTaskId: uuidSchema.optional(),
    /** `true` si la demande avait déjà été reçue (même `sourceModule` + `sourceRef`). */
    replayed: z.boolean(),
  })
  .strict()
  .refine((r) => r.deliveryMode === 'package' || r.directModeGate.allowed, {
    message: 'mode direct sans barrière levée',
    path: ['deliveryMode'],
  });
/** Réponse de `POST /api/v1/m6/submissions`. */
export type M6CreateSubmissionResponse = z.infer<typeof m6CreateSubmissionResponseSchema>;

/** Filtres de `GET /submissions`. */
export const m6ListSubmissionsQuerySchema = pageRequestQuerySchema.extend({
  sourceModule: m6SubmissionSourceModuleSchema.optional(),
  sourceRef: m6SourceRefSchema.optional(),
  authority: csvQuery(submissionAuthoritySchema).optional(),
  status: csvQuery(submissionStatusSchema).optional(),
  deadlineId: uuidSchema.optional(),
});

// ───────────────────────────── Transmissions ─────────────────────────────

/** Vue d'une transmission (`M6Transmission`). */
export const m6TransmissionViewSchema = z
  .object({
    id: uuidSchema,
    submissionId: uuidSchema,
    packageId: uuidSchema.optional(),
    channel: submissionChannelSchema,
    environment: m6EnvironmentSchema,
    mode: m6DeliveryModeSchema,
    attempt: z.number().int().positive(),
    status: m6TransmissionStatusSchema,
    queuedAt: isoInstantSchema,
    sentAt: isoInstantSchema.optional(),
    messageId: z.string().max(500).optional(),
    coreId: z.string().max(200).optional(),
    /** Heure officielle de réception (*ACK Receipt*, REQ-M6-008). */
    hcOfficialReceiptAt: isoInstantSchema.optional(),
    /** Jour ouvrable réputé de réception (REQ-M6-009). */
    deemedReceiptDate: isoDateSchema.optional(),
    /** Code d'erreur technique (jamais de PII). */
    lastErrorCode: z.string().max(100).optional(),
    nextRetryAt: isoInstantSchema.optional(),
    initiatedById: uuidSchema,
    fallbackOfId: uuidSchema.optional(),
    outageId: uuidSchema.optional(),
  })
  .strict();
/** Vue d'une transmission. */
export type M6TransmissionView = z.infer<typeof m6TransmissionViewSchema>;

/** Vue d'un accusé (`M6Acknowledgement` ; le contenu brut reste en WORM, hors API). */
export const m6AcknowledgementViewSchema = z
  .object({
    id: uuidSchema,
    transmissionId: uuidSchema.optional(),
    type: m6AckTypeSchema,
    receivedAt: isoInstantSchema,
    rawSha256: sha256HexSchema,
    messageId: z.string().max(500).optional(),
    coreId: z.string().max(200).optional(),
    officialTimestamp: isoInstantSchema.optional(),
    ackCode: m6E2bAckCodeSchema.optional(),
    matchMethod: m6AckMatchMethodSchema.optional(),
    matchedById: uuidSchema.optional(),
  })
  .strict();

/** Vue d'une preuve d'envoi (`M6DeliveryProof`). */
export const m6DeliveryProofViewSchema = z
  .object({
    id: uuidSchema,
    transmissionId: uuidSchema,
    kind: m6ProofKindSchema,
    fileId: uuidSchema,
    sha256: sha256HexSchema,
    confirmationNumber: z.string().max(100).optional(),
    capturedAt: isoInstantSchema,
    capturedById: uuidSchema,
  })
  .strict();

/** Détail d'une transmission : chronologie des accusés et des preuves. */
export const m6TransmissionDetailSchema = z
  .object({
    transmission: m6TransmissionViewSchema,
    acknowledgements: z.array(m6AcknowledgementViewSchema),
    proofs: z.array(m6DeliveryProofViewSchema),
    /** Échéance amont (`Submission.deadlineId`). */
    upstreamDeadlineId: uuidSchema.optional(),
  })
  .strict();

/** Détail d'une soumission (`GET /submissions/{id}`). */
export const m6SubmissionDetailSchema = z
  .object({
    submission: m6SubmissionViewSchema,
    packages: z.array(m6PackageSummarySchema),
    transmissions: z.array(m6TransmissionViewSchema),
  })
  .strict();

/**
 * Corps de `POST /packages/{id}/transmit` : mise en file d'un paquet `signed`. Le mode effectif
 * est `package` tant que la barrière n'est pas levée (la transmission passe alors à
 * `manual_pending`).
 */
export const m6TransmitPackageBodySchema = z
  .object({ channel: submissionChannelSchema, environment: m6EnvironmentSchema })
  .strict();

/** Réponse de `POST /packages/{id}/transmit`. */
export const m6TransmitPackageResponseSchema = z
  .object({
    transmission: m6TransmissionViewSchema,
    directModeGate: m6DirectModeGateSchema,
  })
  .strict()
  .refine((r) => r.transmission.mode === 'package' || r.directModeGate.allowed, {
    message: 'mode direct sans barrière levée',
    path: ['transmission', 'mode'],
  });

/** Corps de `POST /transmissions/{id}/manual-record` (mode paquet, canaux assistés). */
export const m6ManualRecordBodySchema = z
  .object({
    sentAt: isoInstantSchema,
    proofs: z
      .array(
        z
          .object({
            kind: m6ProofKindSchema,
            file: m6FileRefSchema,
            confirmationNumber: z.string().trim().min(1).max(100).optional(),
          })
          .strict(),
      )
      .min(1),
    ackFiles: z.array(m6FileRefSchema).default([]),
  })
  .strict();

/** Filtres de `GET /transmissions`. */
export const m6ListTransmissionsQuerySchema = pageRequestQuerySchema.extend({
  authority: csvQuery(submissionAuthoritySchema).optional(),
  channel: csvQuery(submissionChannelSchema).optional(),
  status: csvQuery(m6TransmissionStatusSchema).optional(),
  dossierId: uuidSchema.optional(),
  submissionId: uuidSchema.optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

/** Chaîne de requête de `GET /transmissions/export` (journal, export audité). */
export const m6ExportTransmissionsQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']),
  from: isoInstantSchema,
  to: isoInstantSchema,
  authority: csvQuery(submissionAuthoritySchema).optional(),
});

/** Corps de `POST /transmissions/{id}/fallback` (repli vers un autre canal). */
export const m6FallbackBodySchema = z
  .object({ channel: submissionChannelSchema, reason: reasonSchema })
  .strict();

// ───────────────────────────── Accusés ─────────────────────────────

/** Corps de `POST /acknowledgements/import` (ACK téléchargé, PDF de rejet, `.eml`). */
export const m6ImportAcknowledgementBodySchema = z
  .object({ file: m6FileRefSchema, typeHint: m6AckTypeSchema.optional() })
  .strict();

/** Réponse de `POST /acknowledgements/import` : accusé analysé + proposition de rapprochement. */
export const m6ImportAcknowledgementResponseSchema = z
  .object({
    acknowledgement: m6AcknowledgementViewSchema,
    proposedTransmissionIds: z.array(uuidSchema),
  })
  .strict();

/** Corps de `POST /acknowledgements/{id}/match`. */
export const m6MatchAcknowledgementBodySchema = z
  .object({ transmissionId: uuidSchema, reason: reasonSchema.optional() })
  .strict();

/** Réponse de `POST /acknowledgements/{id}/match`. */
export const m6MatchAcknowledgementResponseSchema = z
  .object({
    acknowledgement: m6AcknowledgementViewSchema,
    transmission: m6TransmissionViewSchema,
  })
  .strict();

// ───────────────────────────── Canaux et certificats ─────────────────────────────

/** Destinataires d'un canal hors CESG (adresses et numéros institutionnels). */
export const m6ChannelRecipientsSchema = z
  .object({
    emails: z.array(z.string().email()).optional(),
    faxNumbers: z.array(z.string().max(50)).optional(),
  })
  .strict();

/** Configuration d'un canal (`M6ChannelConfig`). */
export const m6ChannelConfigViewSchema = z
  .object({
    id: uuidSchema,
    channel: submissionChannelSchema,
    authority: submissionAuthoritySchema,
    environment: m6EnvironmentSchema,
    /** Défaut `package`. */
    mode: m6DeliveryModeSchema,
    /** Défaut `false`. */
    enabled: z.boolean(),
    endpointUrl: z.string().url().optional(),
    as2LocalId: z.string().max(200).optional(),
    as2PartnerId: z.string().max(200).optional(),
    routingHeaders: z.record(z.string().max(100), z.string().max(500)).optional(),
    certificateId: uuidSchema.optional(),
    partnerCertificateId: uuidSchema.optional(),
    recipients: m6ChannelRecipientsSchema.optional(),
    portalUrl: z.string().url().optional(),
    /** OQ/PQ approuvé par M7 (exigé pour `mode = direct`). */
    validationRecordId: z.string().max(200).optional(),
    approvedById: uuidSchema.optional(),
    approvedAt: isoInstantSchema.optional(),
    qaApprovedById: uuidSchema.optional(),
    qaApprovedAt: isoInstantSchema.optional(),
    healthStatus: m6ChannelHealthStatusSchema,
    lastHealthCheckAt: isoInstantSchema.optional(),
    directModeGate: m6DirectModeGateSchema,
  })
  .strict()
  .refine((c) => c.mode === 'package' || c.directModeGate.allowed, {
    message: 'mode direct sans barrière levée',
    path: ['mode'],
  });

/** Corps de `PUT /channels/{id}` (raison obligatoire ; `mode = direct` = demande RA). */
export const m6UpdateChannelBodySchema = z
  .object({
    mode: m6DeliveryModeSchema.optional(),
    enabled: z.boolean().optional(),
    endpointUrl: z.string().url().optional(),
    as2LocalId: z.string().max(200).optional(),
    as2PartnerId: z.string().max(200).optional(),
    routingHeaders: z.record(z.string().max(100), z.string().max(500)).optional(),
    certificateId: uuidSchema.optional(),
    partnerCertificateId: uuidSchema.optional(),
    recipients: m6ChannelRecipientsSchema.optional(),
    portalUrl: z.string().url().optional(),
    validationRecordId: z.string().max(200).optional(),
    reason: reasonSchema,
  })
  .strict();

/** Corps de `POST /channels/{id}/approve-direct` (co-approbation `qa`, §4). */
export const m6ApproveDirectModeBodySchema = z
  .object({ esign: esignProofSchema, reason: reasonSchema })
  .strict();

/** Vue d'un certificat (`M6Certificate` ; la clé privée reste dans le coffre). */
export const m6CertificateViewSchema = z
  .object({
    id: uuidSchema,
    purpose: m6CertificatePurposeSchema,
    environment: m6EnvironmentSchema,
    subjectDn: z.string().min(1).max(1000),
    issuerDn: z.string().min(1).max(1000),
    serialNumber: z.string().min(1).max(200),
    fingerprintSha256: sha256HexSchema,
    notBefore: isoInstantSchema,
    notAfter: isoInstantSchema,
    keyVaultRef: z.string().max(500).optional(),
    status: m6CertificateStatusSchema,
  })
  .strict();

/** Corps de `POST /certificates` : certificat public PEM (X.509 v3, REQ-M6-005). */
export const m6RegisterCertificateBodySchema = z
  .object({
    purpose: m6CertificatePurposeSchema,
    environment: m6EnvironmentSchema,
    pem: z
      .string()
      .max(20000)
      .regex(/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/, 'PEM attendu'),
    /** Référence de la clé privée dans le coffre (jamais la clé elle-même). */
    keyVaultRef: z.string().max(500).optional(),
    reason: reasonSchema,
  })
  .strict();

// ───────────────────────────── Démarches externes ─────────────────────────────

/** Vue d'une démarche externe (`M6ExternalEnrollment`, §11.1). */
export const m6EnrollmentViewSchema = z
  .object({
    id: uuidSchema,
    kind: m6EnrollmentKindSchema,
    environment: m6EnvironmentSchema.optional(),
    status: m6EnrollmentStatusSchema,
    ownerPersonId: uuidSchema.optional(),
    startedAt: isoInstantSchema.optional(),
    testPassedAt: isoInstantSchema.optional(),
    productionAt: isoInstantSchema.optional(),
    expiresAt: isoInstantSchema.optional(),
    evidenceDocumentIds: z.array(uuidSchema),
    notes: z.string().max(2000).optional(),
  })
  .strict();

/** Paramètre de chemin `{kind}`. */
export const m6EnrollmentParamsSchema = z.object({ kind: m6EnrollmentKindSchema });

/** Corps de `PUT /enrollments/{kind}`. */
export const m6UpdateEnrollmentBodySchema = z
  .object({
    environment: m6EnvironmentSchema.optional(),
    status: m6EnrollmentStatusSchema,
    ownerPersonId: uuidSchema.optional(),
    expiresAt: isoInstantSchema.optional(),
    evidenceDocumentIds: z.array(uuidSchema).optional(),
    notes: z.string().max(2000).optional(),
    reason: reasonSchema,
  })
  .strict()
  .refine(
    (b) =>
      !['test_passed', 'production'].includes(b.status) || (b.evidenceDocumentIds ?? []).length > 0,
    { message: 'preuve exigée pour test_passed et production', path: ['evidenceDocumentIds'] },
  );

// ───────────────────────────── Pannes et repli ─────────────────────────────

/** Vue d'une panne de canal (`M6ChannelOutage`). */
export const m6OutageViewSchema = z
  .object({
    id: uuidSchema,
    channel: submissionChannelSchema,
    authority: submissionAuthoritySchema.optional(),
    startedAt: isoInstantSchema,
    endedAt: isoInstantSchema.optional(),
    source: m6OutageSourceSchema,
    declaredById: uuidSchema,
    description: z.string().min(1).max(2000),
    /** N° de billet FDA ou HC. */
    externalRef: z.string().max(200).optional(),
    /** Soumissions dont l'échéance amont est menacée (`M6_FALLBACK_SWITCH`). */
    threatenedSubmissionIds: z.array(uuidSchema),
  })
  .strict();

/** Corps de `POST /outages`. */
export const m6DeclareOutageBodySchema = z
  .object({
    channel: submissionChannelSchema,
    authority: submissionAuthoritySchema.optional(),
    source: m6OutageSourceSchema.default('user'),
    startedAt: isoInstantSchema.optional(),
    description: z.string().trim().min(1).max(2000),
    externalRef: z.string().max(200).optional(),
  })
  .strict();

/** Corps de `PATCH /outages/{id}/close`. */
export const m6CloseOutageBodySchema = z
  .object({ endedAt: isoInstantSchema.optional(), reason: reasonSchema })
  .strict();

/** Filtres de `GET /outages`. */
export const m6ListOutagesQuerySchema = pageRequestQuerySchema.extend({
  open: z.enum(['true', 'false']).optional(),
  channel: csvQuery(submissionChannelSchema).optional(),
});

// ───────────────────────────── Rapprochement et tableau de bord ─────────────────────────────

/** Rapport de rapprochement (`M6Reconciliation`). */
export const m6ReconciliationViewSchema = z
  .object({
    id: uuidSchema,
    runAt: isoInstantSchema,
    periodFrom: isoInstantSchema,
    periodTo: isoInstantSchema,
    checkedCount: z.number().int().nonnegative(),
    anomalies: z.array(
      z.object({ transmissionId: uuidSchema, code: m6ReconciliationAnomalyCodeSchema }).strict(),
    ),
    reviewedById: uuidSchema.optional(),
    reviewedAt: isoInstantSchema.optional(),
    reviewSignatureId: uuidSchema.optional(),
  })
  .strict();

/** Filtres de `GET /reconciliations`. */
export const m6ListReconciliationsQuerySchema = pageRequestQuerySchema.extend({
  reviewed: z.enum(['true', 'false']).optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

/** Corps de `POST /reconciliations/{id}/review` (revue signée, signification `reviewed`). */
export const m6ReviewReconciliationBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Chaîne de requête de `GET /dashboard`. */
export const m6DashboardQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
});

/** Indicateurs du tableau de bord M6 (§9 ; agrégats sans PII). */
export const m6DashboardSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    transmissionsByAuthorityMonth: z.array(
      z
        .object({
          authority: submissionAuthoritySchema,
          month: m6MonthSchema,
          count: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    /** Délai médian envoi → *ACK Receipt*, en minutes (`null` sans donnée). */
    medianSendToHcReceiptMinutes: z.number().nonnegative().nullable(),
    hcValidationRejectionRate: z.number().min(0).max(1),
    overdueAcknowledgements: z.number().int().nonnegative(),
    manualSendsWithoutProof: z.number().int().nonnegative(),
    certificatesExpiringWithin60Days: z.number().int().nonnegative(),
    sentBeforeUpstreamDeadlineRate: z.number().min(0).max(1),
    channelsDown: z.number().int().nonnegative(),
  })
  .strict();

// ───────────────────────────── Compléments de la suite M6 (M6-02) ─────────────────────────────

/** Filtres de `GET /dossier-id-requests`. */
export const m6ListDossierIdRequestsQuerySchema = pageRequestQuerySchema.extend({
  status: csvQuery(m6DossierIdRequestStatusSchema).optional(),
});

/** Corps de `POST /dossier-id-requests/{id}/assign` : numéro attribué par Santé Canada. */
export const m6AssignDossierIdBodySchema = z
  .object({ dossierId: uuidSchema, reason: reasonSchema })
  .strict();

/** Liste des exécutions de validation d'un paquet (`GET /packages/{id}/validation-runs`). */
export const m6ValidationRunListSchema = z.array(m6ValidationRunViewSchema);

/** Responsable d'un élément du tableau de suivi (rôle ou utilisateur). */
export const m6BoardOwnerSchema = z
  .object({ role: z.string().min(1).max(100).optional(), userId: uuidSchema.optional() })
  .strict();

/** Types d'éléments du tableau de suivi de M6. */
export const M6_BOARD_ITEM_KINDS = [
  'submission',
  'transmission',
  'dossier_id_request',
  'outage',
  'reconciliation',
  'enrollment',
  'certificate',
] as const;
export const m6BoardItemKindSchema = z.enum(M6_BOARD_ITEM_KINDS);

/** Prochaines actions affichées (clés i18n `m6.board.actions.<action>`). */
export const M6_BOARD_ACTIONS = [
  'request_dossier_id',
  'import_rep_xml',
  'assemble',
  'fix_validation',
  'accept_warnings',
  'sign',
  'transmit',
  'upload_and_record',
  'record_proof',
  'wait_mdn',
  'wait_hc_ack',
  'contact_cesg',
  'contact_esg_helpdesk',
  'prepare_correction',
  'confirm_acceptance',
  'start_fallback',
  'close_outage',
  'review_reconciliation',
  'record_dossier_id',
  'renew_certificate',
  'advance_enrollment',
  'none',
] as const;
export const m6BoardActionSchema = z.enum(M6_BOARD_ACTIONS);

/**
 * Élément du tableau de suivi (`GET /board`) : chaque dossier ou transmission affiche son état,
 * son échéance (compte à rebours calculé à l'écran), son responsable et la prochaine action.
 * Aucune PII (numéros lisibles, codes et identifiants seulement).
 */
export const m6BoardItemSchema = z
  .object({
    kind: m6BoardItemKindSchema,
    id: uuidSchema,
    /** Libellé lisible (numéro de dossier, canal, code). */
    label: z.string().min(1).max(200),
    status: z.string().min(1).max(50),
    authority: submissionAuthoritySchema.optional(),
    channel: submissionChannelSchema.optional(),
    dueAt: isoInstantSchema.nullable(),
    owner: m6BoardOwnerSchema,
    nextAction: m6BoardActionSchema,
    href: z.string().min(1).max(300),
  })
  .strict();
export type M6BoardItem = z.infer<typeof m6BoardItemSchema>;

/** Sections du tableau de suivi. */
export const M6_BOARD_SECTIONS = [
  'submissions',
  'transmissions',
  'queue',
  'dossiers',
  'enrollments',
  'outages',
  'reconciliation',
] as const;
export const m6BoardSectionSchema = z.enum(M6_BOARD_SECTIONS);

/** Chaîne de requête de `GET /board`. */
export const m6BoardQuerySchema = z.object({ section: m6BoardSectionSchema.optional() });

/** Réponse de `GET /board`. */
export const m6BoardSchema = z.object({ items: z.array(m6BoardItemSchema) }).strict();

/** Étape d'une liste de contrôle d'envoi assisté (clé i18n, sans PII). */
export const m6AssistanceStepSchema = z
  .object({ key: z.string().min(1).max(100), done: z.boolean() })
  .strict();

/**
 * Assistance d'un envoi hors CESG (`GET /transmissions/{id}/assistance`) : courriel (`.eml`
 * prêt, envoi réel désactivé par défaut), portail (lien configuré, données à copier, liste de
 * contrôle), télécopieur (page de garde sans PII, saisie manuelle consignée), USP (paquet).
 */
export const m6TransmissionAssistanceSchema = z
  .object({
    transmissionId: uuidSchema,
    channel: submissionChannelSchema,
    kind: z.enum(['email', 'portal', 'fax', 'upload', 'mail']),
    /** Envoi réel possible par BioVigil (sinon : action humaine + preuve). */
    automated: z.boolean(),
    /** Destinataires configurés (vides par défaut). */
    recipients: z.array(z.string().max(200)),
    portalUrl: z.string().url().optional(),
    /** Pièce générée (`.eml`, page de garde) dans le stockage WORM. */
    artifact: z
      .object({ fileId: uuidSchema, sha256: sha256HexSchema, mime: z.string().max(200) })
      .strict()
      .optional(),
    subject: z.string().max(300).optional(),
    checklist: z.array(m6AssistanceStepSchema),
    /** Preuve attendue avant cette heure (`M6_PORTAL_PROOF`). */
    proofDueAt: isoInstantSchema.optional(),
    acceptedProofKinds: z.array(m6ProofKindSchema),
  })
  .strict();
export type M6TransmissionAssistance = z.infer<typeof m6TransmissionAssistanceSchema>;

/** Modèles REP suivis par la veille (`M6_REP_VERSION_WATCH`). */
export const M6_REP_WATCHED_TEMPLATES = ['co', 'rt', 'pi'] as const;
export const m6RepWatchedTemplateSchema = z.enum(M6_REP_WATCHED_TEMPLATES);

/** Version d'un modèle REP consignée (`GET /rep-versions`). */
export const m6RepVersionObservationSchema = z
  .object({
    id: uuidSchema,
    template: m6RepWatchedTemplateSchema,
    version: z.string().min(1).max(50),
    observedAt: isoInstantSchema,
    source: z.enum(['seed', 'watch', 'manual']),
    sourceSha256: sha256HexSchema.optional(),
    changed: z.boolean(),
    taskId: uuidSchema.optional(),
  })
  .strict();
export type M6RepVersionObservation = z.infer<typeof m6RepVersionObservationSchema>;

/** Corps de `POST /rep-versions` : version constatée manuellement. */
export const m6RecordRepVersionBodySchema = z
  .object({
    template: m6RepWatchedTemplateSchema,
    version: z.string().trim().min(1).max(50),
    reason: reasonSchema,
  })
  .strict();

/** Réponse de `POST /packages/{id}/sign-challenge` (défi `@biovigil/esign`). */
export const m6SignChallengeResponseSchema = signatureChallengeSchema;
