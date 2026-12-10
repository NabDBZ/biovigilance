/**
 * Schémas Zod des entrées et sorties REST de M4 (`/api/v1/m4/...`, M4 §7), d'après le modèle
 * de données du §5.
 *
 * Corps JSON stricts (`.strict()`) ; horodatages en UTC (`IsoInstant`) ; dates locales
 * (`IsoDate`). Un endpoint qui signe reçoit `esign: EsignProof` (l'instantané est calculé côté
 * serveur). Les champs PII (plaignant, description libre, contacts) sont masqués dans les
 * réponses sauf permission `m4.complaint.unmask_pii` : `piiMasked = true` et valeur `null`.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '../../common.js';
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../../common.js';
import { deadlineViewSchema } from '../../deadlines.js';
import { dinSchema } from '../../enums.js';
import { esignProofSchema } from '../../esign.js';
import {
  m4AuthorityRequestBasisSchema,
  m4ComplaintCategorySchema,
  m4ComplaintChannelSchema,
  m4ComplaintStatusSchema,
  m4ConsigneeChannelSchema,
  m4ConsigneeResponseSchema,
  m4DestructionModeSchema,
  m4DestructionOriginSchema,
  m4DestructionStatusSchema,
  m4DiscontinuationStatusSchema,
  m4DistributionLevelSchema,
  m4EffectivenessMethodSchema,
  m4EffectivenessResultSchema,
  m4HcReportTypeSchema,
  m4HhaDecisionSchema,
  m4HhaProbabilitySchema,
  m4HhaSeveritySchema,
  m4HhaSourceTypeSchema,
  m4ImportErrorSeveritySchema,
  m4ImportKindSchema,
  m4ImportSourceSchema,
  m4ImportStatusSchema,
  m4MonthlyReportStatusSchema,
  m4RecallClassSchema,
  m4RecallStatusSchema,
  m4ReportUnitSchema,
  m4ReporterTypeSchema,
  m4RequestingAuthoritySchema,
  m4ReturnDispositionSchema,
  m4ReturnStatusSchema,
  m4ReturnTypeSchema,
  m4RsdHcChannelSchema,
  m4RsdIncidentStatusSchema,
  m4RsdIncidentTypeSchema,
  m4RsdRegisterKindSchema,
  m4ShortageChangeTypeSchema,
  m4ShortageRuleSchema,
  m4ShortageSignalSourceSchema,
  m4ShortageStatusSchema,
  m4StockLocationSchema,
  m4WrittenOrderBasisSchema,
} from '../enums.js';
import { m4ImportDateOrTimestampSchema } from '../import/manifest.js';

// ───────────────────────────── Communs ─────────────────────────────

/** Paramètre de chemin `{id}`. */
export const m4IdParamsSchema = z.object({ id: uuidSchema });
/** Paramètres `{id}` + `{cid}` (destinataire d'un rappel). */
export const m4ConsigneeParamsSchema = z.object({ id: uuidSchema, cid: uuidSchema });
/** Paramètres `{id}` + `{uid}` (mise à jour d'une pénurie). */
export const m4ShortageUpdateParamsSchema = z.object({ id: uuidSchema, uid: uuidSchema });
/** Période `AAAA-MM`. */
export const m4PeriodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'période AAAA-MM attendue');
/** Paramètre `{period}`. */
export const m4PeriodParamsSchema = z.object({ period: m4PeriodSchema });
/** Paramètre `{kind}` d'un registre RSD. */
export const m4RegisterParamsSchema = z.object({ kind: m4RsdRegisterKindSchema });
/** Numéro lisible métier (ex. `BIO-RAP-2027-0001`). */
export const m4NumberSchema = z.string().regex(/^BIO-[A-Z0-9-]+$/);
/** Texte libre court sans PII de patient. */
const text = (max = 2000) => z.string().trim().min(1).max(max);
/** Quantité en unités (strictement positive). */
const qtyUnits = z.number().int().positive();
/** Quantité de base (mg), décimal en chaîne pour préserver 6 décimales. */
export const m4QtyBaseSchema = z
  .string()
  .regex(/^-?\d{1,12}(\.\d{1,6})?$/, 'décimal (18,6) attendu');
/** Corps signé minimal `{esign}`. */
export const m4EsignBodySchema = z.object({ esign: esignProofSchema }).strict();
/** Référence CAPA. */
const capaRef = z.string().trim().min(1).max(64);
/** Échéances d'une entité (vue M0). */
const deadlines = z.array(deadlineViewSchema);

// ───────────────────────────── Imports ─────────────────────────────

/** Corps JSON de `POST /imports` (les lignes sont au format du §11.3, validées par le travailleur). */
export const m4ImportCreateBodySchema = z
  .object({
    kind: m4ImportKindSchema,
    schemaVersion: z.literal('m4-import/1.0'),
    periodStart: m4ImportDateOrTimestampSchema,
    periodEnd: m4ImportDateOrTimestampSchema,
    periodClosed: z.boolean(),
    facilityLicenceNumber: z.string().trim().min(1).max(40).optional(),
    sha256: sha256HexSchema,
    supersedes: uuidSchema.optional(),
    /** Lignes JSON (mêmes champs que les colonnes CSV du §11.3) ; l’envoi de fichier passe par multipart. */
    rows: z
      .array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])))
      .max(500_000),
  })
  .strict();

/** Filtres de `GET /imports`. */
export const m4ImportListQuerySchema = pageRequestQuerySchema.extend({
  kind: m4ImportKindSchema.optional(),
  status: m4ImportStatusSchema.optional(),
});

/** Lot d'import (`M4ImportBatch`). */
export const m4ImportBatchSchema = z
  .object({
    id: uuidSchema,
    kind: m4ImportKindSchema,
    source: m4ImportSourceSchema,
    schemaVersion: z.string(),
    sha256: sha256HexSchema,
    /** Objet WORM des lignes validées en attente (lot M4-28) ; nul pour un lot rejeté. */
    fileRef: z.string().nullable().optional(),
    periodStart: isoInstantSchema,
    periodEnd: isoInstantSchema,
    periodClosed: z.boolean(),
    facilityLicenceId: uuidSchema.nullable(),
    rowCount: z.number().int().nonnegative(),
    errorCount: z.number().int().nonnegative(),
    warningCount: z.number().int().nonnegative(),
    status: m4ImportStatusSchema,
    submittedById: uuidSchema,
    acceptedById: uuidSchema.nullable(),
    acceptedAt: isoInstantSchema.nullable(),
    supersedesId: uuidSchema.nullable(),
    receivedAt: isoInstantSchema,
  })
  .strict();

/** Erreur de validation d'une ligne (`M4ImportError`) ; message sans PII. */
export const m4ImportErrorSchema = z
  .object({
    id: uuidSchema,
    rowNumber: z.number().int().nonnegative(),
    field: z.string().nullable(),
    code: z.string().regex(/^[EW]_[A-Z0-9_]+$/),
    severity: m4ImportErrorSeveritySchema,
    message: z.string(),
  })
  .strict();

/** Corps de `POST /imports/{id}/accept`. */
export const m4ImportAcceptBodySchema = z.object({ reason: reasonSchema.optional() }).strict();

// ───────────────────────────── Plaintes ─────────────────────────────

/** Corps de `POST /complaints` (`ComplaintCreate`). */
export const m4ComplaintCreateBodySchema = z
  .object({
    receivedAt: isoInstantSchema,
    channel: m4ComplaintChannelSchema,
    reporterType: m4ReporterTypeSchema,
    /** PII. */
    reporterName: z.string().trim().min(1).max(200).optional(),
    /** PII. */
    reporterContact: z.string().trim().min(1).max(300).optional(),
    productPresentationId: uuidSchema,
    lotId: uuidSchema.optional(),
    category: m4ComplaintCategorySchema,
    /** PII (texte libre). */
    description: text(10_000),
    hasAdverseEvent: z.boolean(),
    licensorPartnerId: uuidSchema.optional(),
    /** Saisie antérieure à la création : motif obligatoire (audit). */
    backdatedReason: reasonSchema.optional(),
  })
  .strict();

/** Plainte (`Complaint`) ; champs PII `null` si `piiMasked`. */
export const m4ComplaintSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    receivedAt: isoInstantSchema,
    channel: m4ComplaintChannelSchema,
    reporterType: m4ReporterTypeSchema,
    reporterName: z.string().nullable(),
    reporterContact: z.string().nullable(),
    description: z.string().nullable(),
    piiMasked: z.boolean(),
    productPresentationId: uuidSchema,
    lotId: uuidSchema.nullable(),
    category: m4ComplaintCategorySchema,
    hasAdverseEvent: z.boolean(),
    m1CaseId: uuidSchema.nullable(),
    rsdRelevant: z.boolean(),
    rsdIncidentId: uuidSchema.nullable(),
    critical: z.boolean(),
    licensorPartnerId: uuidSchema.nullable(),
    licensorNotifiedAt: isoInstantSchema.nullable(),
    licensorReference: z.string().nullable(),
    rootCause: z.string().nullable(),
    capaRef: z.string().nullable(),
    hhaId: uuidSchema.nullable(),
    status: m4ComplaintStatusSchema,
    closedAt: isoInstantSchema.nullable(),
    retentionUntil: isoDateSchema.nullable(),
    deadlines,
  })
  .strict();

/** Corps de `POST /complaints/{id}/triage`. */
export const m4ComplaintTriageBodySchema = z
  .object({
    category: m4ComplaintCategorySchema,
    hasAdverseEvent: z.boolean(),
    rsdRelevant: z.boolean(),
    critical: z.boolean(),
  })
  .strict();

/** Corps de `POST /complaints/{id}/licensor-notice`. */
export const m4LicensorNoticeBodySchema = z
  .object({
    licensorPartnerId: uuidSchema,
    notifiedAt: isoInstantSchema,
    attachmentId: uuidSchema,
  })
  .strict();

/** Corps de `POST /complaints/{id}/licensor-response`. */
export const m4LicensorResponseBodySchema = z
  .object({
    receivedAt: isoInstantSchema,
    licensorReference: z.string().trim().min(1).max(80).optional(),
    attachmentId: uuidSchema,
    rootCause: text().optional(),
  })
  .strict();

/** Corps de `POST /complaints/{id}/close`. */
export const m4ComplaintCloseBodySchema = z
  .object({ capaRef: capaRef.optional(), rootCause: text().optional(), esign: esignProofSchema })
  .strict();

// ───────────────────────────── ERS ─────────────────────────────

/** Rubriques de l'annexe A (nécessité médicale, 11 rubriques) : texte par rubrique. */
export const m4MedicalNecessitySchema = z
  .object({
    sections: z
      .array(z.object({ code: z.string().regex(/^A\d{1,2}$/), answer: text(5000) }).strict())
      .min(1)
      .max(11),
  })
  .strict();

/** Corps de `POST /hha` (`HhaInput`). */
export const m4HhaCreateBodySchema = z
  .object({
    sourceType: m4HhaSourceTypeSchema,
    sourceId: uuidSchema.optional(),
    hazard: text(),
    exposedPopulation: text(),
    probability: m4HhaProbabilitySchema,
    severity: m4HhaSeveritySchema,
    proposedClass: m4RecallClassSchema.optional(),
    medicalNecessity: m4MedicalNecessitySchema,
    shortageRisk: z.boolean(),
  })
  .strict();

/** Corps de `PATCH /hha/{id}` (champs modifiables avant la décision). */
export const m4HhaPatchBodySchema = partialNoDefaults(
  m4HhaCreateBodySchema.omit({ sourceType: true, sourceId: true }),
).strict();

/** Évaluation des risques pour la santé (`Hha`). */
export const m4HhaSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    sourceType: m4HhaSourceTypeSchema,
    sourceId: uuidSchema.nullable(),
    hazard: z.string(),
    exposedPopulation: z.string(),
    probability: m4HhaProbabilitySchema,
    severity: m4HhaSeveritySchema,
    proposedClass: m4RecallClassSchema.nullable(),
    medicalNecessity: m4MedicalNecessitySchema,
    shortageRisk: z.boolean(),
    decision: m4HhaDecisionSchema.nullable(),
    decidedAt: isoInstantSchema.nullable(),
    documentVersionId: uuidSchema.nullable(),
    recallId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `POST /hha/{id}/decide` (la signature fixe `decidedAt` = jour 0 du rappel). */
export const m4HhaDecideBodySchema = z
  .object({
    decision: m4HhaDecisionSchema,
    proposedClass: m4RecallClassSchema.optional(),
    /** Requis si `decision = recall`. */
    recall: z
      .object({
        lotIds: z.array(uuidSchema).min(1),
        levels: z.array(m4DistributionLevelSchema).min(1),
        retailExclusionJustification: text().optional(),
        reason: text(),
        problemIdentifiedAt: isoInstantSchema,
        plannedStartAt: isoInstantSchema,
        plannedEndAt: isoInstantSchema,
        causesShortage: z.boolean(),
        orderedByMinister: z.boolean(),
        orderReceivedAt: isoInstantSchema.optional(),
      })
      .strict()
      .optional(),
    esign: esignProofSchema,
  })
  .strict()
  .refine(
    (b) => b.decision !== 'recall' || (b.recall !== undefined && b.proposedClass !== undefined),
    {
      message: 'un rappel exige `recall` et `proposedClass`',
      path: ['recall'],
    },
  );

// ───────────────────────────── Rappels ─────────────────────────────

/** Filtres de `GET /recalls`. */
export const m4RecallListQuerySchema = pageRequestQuerySchema.extend({
  status: m4RecallStatusSchema.optional(),
  recallClass: m4RecallClassSchema.optional(),
  productPresentationId: uuidSchema.optional(),
});

/** Lot visé par un rappel (`M4RecallLot`). */
export const m4RecallLotSchema = z
  .object({
    lotId: uuidSchema,
    qtyManufacturedOrImported: z.number().int().nonnegative(),
    qtyDistributedCa: z.number().int().nonnegative(),
    qtyExported: z.number().int().nonnegative(),
    qtyOnHandAtDecision: z.number().int().nonnegative(),
    distributionFrom: isoDateSchema,
    distributionTo: isoDateSchema.nullable(),
    qtyReturned: z.number().int().nonnegative(),
    qtyDestroyed: z.number().int().nonnegative(),
    qtyConsumedOrUnrecoverable: z.number().int().nonnegative(),
    qtyUnaccounted: z.number().int(),
  })
  .strict();

/** Rapport à Santé Canada (`RecallHcReport`). */
export const m4RecallHcReportSchema = z
  .object({
    id: uuidSchema,
    recallId: uuidSchema,
    type: m4HcReportTypeSchema,
    deadlineId: uuidSchema.nullable(),
    documentVersionId: uuidSchema,
    submissionId: uuidSchema.nullable(),
    sentAt: isoInstantSchema.nullable(),
    hcRequestReceivedAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Rappel (`Recall`) avec ses échéances. */
export const m4RecallSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    hhaId: uuidSchema,
    recallClass: m4RecallClassSchema,
    hcAssignedClass: m4RecallClassSchema.nullable(),
    levels: z.array(m4DistributionLevelSchema),
    retailExclusionJustification: z.string().nullable(),
    reason: z.string(),
    problemIdentifiedAt: isoInstantSchema,
    decisionAt: isoInstantSchema,
    plannedStartAt: isoInstantSchema,
    startedAt: isoInstantSchema.nullable(),
    plannedEndAt: isoInstantSchema,
    endedAt: isoInstantSchema.nullable(),
    orderedByMinister: z.boolean(),
    orderReceivedAt: isoInstantSchema.nullable(),
    publicCommunication: z.boolean(),
    causesShortage: z.boolean(),
    shortageId: uuidSchema.nullable(),
    hcReference: z.string().nullable(),
    hcPhoneNotifiedAt: isoInstantSchema.nullable(),
    capaRef: z.string().nullable(),
    status: m4RecallStatusSchema,
    closedAt: isoInstantSchema.nullable(),
    lots: z.array(m4RecallLotSchema),
    hcReports: z.array(m4RecallHcReportSchema),
    deadlines,
  })
  .strict();

/** Corps de `POST /recalls/{id}/hc-reports`. */
export const m4RecallHcReportBodySchema = z
  .object({
    type: m4HcReportTypeSchema,
    documentVersionId: uuidSchema,
    /** Pour une demande de Santé Canada (`additional_info`, `additional_comms`, préliminaire). */
    hcRequestReceivedAt: isoInstantSchema.optional(),
    /** Échéance fixée par le ministre (forme `explicit`). */
    hcDueAt: isoInstantSchema.optional(),
  })
  .strict();

/** Réponse de `POST /recalls/{id}/hc-reports` : rapport et soumission M6 créée (INT-02). */
export const m4RecallHcReportCreatedSchema = z
  .object({ report: m4RecallHcReportSchema, submissionId: uuidSchema })
  .strict();

/** Corps de `POST /recalls/{id}/consignees/generate`. */
export const m4ConsigneeGenerateBodySchema = z
  .object({
    lotIds: z.array(uuidSchema).min(1),
    includeSamples: z.boolean(),
    includeInTransit: z.boolean(),
  })
  .strict();

/** Destinataire d'un rappel (`Consignee`) ; identifiants seulement (le détail du client est M4Customer). */
export const m4ConsigneeSchema = z
  .object({
    id: uuidSchema,
    recallId: uuidSchema,
    customerId: uuidSchema,
    level: m4DistributionLevelSchema,
    shippedByLot: z.array(
      z
        .object({
          lotId: uuidSchema,
          qtyUnits: qtyUnits,
          firstShip: isoDateSchema,
          lastShip: isoDateSchema,
        })
        .strict(),
    ),
    notifiedAt: isoInstantSchema.nullable(),
    notificationChannel: m4ConsigneeChannelSchema.nullable(),
    ackReceivedAt: isoInstantSchema.nullable(),
    response: m4ConsigneeResponseSchema.nullable(),
    qtyReportedOnHand: z.number().int().nonnegative().nullable(),
    qtyReturned: z.number().int().nonnegative(),
    followUpCount: z.number().int().nonnegative(),
    lastFollowUpAt: isoInstantSchema.nullable(),
  })
  .strict();

/** Liste des destinataires (générée ou gelée). */
export const m4ConsigneeListSchema = z
  .object({
    recallId: uuidSchema,
    consignees: z.array(m4ConsigneeSchema),
    /** Version signée de la liste (après `freeze`). */
    frozenDocumentVersionId: uuidSchema.nullable(),
  })
  .strict();

/** Corps de `PATCH /recalls/{id}/consignees/{cid}`. */
export const m4ConsigneePatchBodySchema = z
  .object({
    notifiedAt: isoInstantSchema.optional(),
    notificationChannel: m4ConsigneeChannelSchema.optional(),
    ackReceivedAt: isoInstantSchema.optional(),
    response: m4ConsigneeResponseSchema.optional(),
    qtyReportedOnHand: z.number().int().nonnegative().optional(),
    qtyReturned: z.number().int().nonnegative().optional(),
    followUpAt: isoInstantSchema.optional(),
    returnFormAttachmentId: uuidSchema.optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'au moins un champ attendu');

/** Corps de `POST /recalls/{id}/effectiveness-checks` (`EffectivenessCheckInput`). */
export const m4EffectivenessCheckBodySchema = z
  .object({
    performedAt: isoInstantSchema,
    method: m4EffectivenessMethodSchema,
    consigneesTotal: z.number().int().nonnegative(),
    notified: z.number().int().nonnegative(),
    responded: z.number().int().nonnegative(),
    nonResponders: z.number().int().nonnegative(),
    result: m4EffectivenessResultSchema,
    notes: text().optional(),
  })
  .strict()
  .refine((c) => c.notified <= c.consigneesTotal && c.responded <= c.notified, {
    message: 'compteurs incohérents',
  });

/** Vérification d'efficacité (`EffectivenessCheck`). */
export const m4EffectivenessCheckSchema = z
  .object({ id: uuidSchema, recallId: uuidSchema, performedById: uuidSchema })
  .extend(m4EffectivenessCheckBodySchema.shape)
  .extend({ notes: z.string().nullable() })
  .strict();

/** Réconciliation d'un rappel, par lot. */
export const m4RecallReconciliationSchema = z
  .object({
    recallId: uuidSchema,
    lots: z.array(
      z
        .object({
          lotId: uuidSchema,
          distributed: z.number().int().nonnegative(),
          returned: z.number().int().nonnegative(),
          destroyed: z.number().int().nonnegative(),
          unaccounted: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /recalls/{id}/end` (dérogation éventuelle pour des non-répondants de type I). */
export const m4RecallEndBodySchema = z
  .object({
    endedAt: isoInstantSchema,
    type1WaiverDocVersionId: uuidSchema.optional(),
    esign: esignProofSchema,
  })
  .strict();

/** Corps de `POST /recalls/{id}/close`. */
export const m4RecallCloseBodySchema = z.object({ capaRef, esign: esignProofSchema }).strict();

/** Corps de `POST /mock-recalls`. */
export const m4MockRecallBodySchema = z
  .object({
    performedAt: isoInstantSchema,
    lotId: uuidSchema,
    hoursToFullTraceability: z.number().nonnegative().max(9999),
    findings: text(),
    documentVersionId: uuidSchema,
  })
  .strict();

/** Rappel simulé (`MockRecall`). */
export const m4MockRecallSchema = m4MockRecallBodySchema.extend({ id: uuidSchema }).strict();

// ───────────────────────────── Pénuries ─────────────────────────────

/** Filtres de `GET /shortage-signals`. */
export const m4ShortageSignalQuerySchema = pageRequestQuerySchema.extend({
  din: dinSchema.optional(),
  /** Horizon en semaines (défaut 26). */
  horizonWeeks: z.coerce.number().int().min(1).max(104).optional(),
});

/** Signal de pénurie (`M4ShortageSignal`). */
export const m4ShortageSignalSchema = z
  .object({
    id: uuidSchema,
    productPresentationId: uuidSchema,
    computedAt: isoInstantSchema,
    source: m4ShortageSignalSourceSchema,
    weeksOfCover: z.number(),
    projectedStockoutDate: isoDateSchema.nullable(),
    inputsHash: z.string(),
  })
  .strict();

/** Corps de `POST /shortages` (depuis un signal ou manuel). */
export const m4ShortageCreateBodySchema = z
  .object({
    productPresentationId: uuidSchema,
    signalId: uuidSchema.optional(),
    signalAt: isoInstantSchema.optional(),
    determinedAt: isoInstantSchema.optional(),
    identifiedAt: isoInstantSchema.optional(),
    anticipatedStartDate: isoDateSchema.optional(),
    actualStartDate: isoDateSchema.optional(),
    estimatedEndDate: isoDateSchema.optional(),
    reasonCode: z.string().trim().min(1).max(40).optional(),
    reasonFr: text().optional(),
    reasonEn: text().optional(),
    tier3: z.boolean().optional(),
    recallId: uuidSchema.optional(),
  })
  .strict()
  .refine((b) => b.determinedAt || b.identifiedAt || b.signalAt, {
    message: 'jour 0 attendu : signalAt, determinedAt ou identifiedAt',
    path: ['determinedAt'],
  });

/** Mise à jour d'une pénurie (`ShortageUpdate`). */
export const m4ShortageUpdateSchema = z
  .object({
    id: uuidSchema,
    shortageId: uuidSchema,
    changeType: m4ShortageChangeTypeSchema,
    changeIdentifiedAt: isoInstantSchema,
    postedAt: isoInstantSchema.nullable(),
    /** Pièce jointe (`Attachment` de M0) de la preuve d'affichage, créée par M4. */
    postingEvidenceId: uuidSchema.nullable(),
  })
  .strict();

/** Pénurie (`Shortage`). */
export const m4ShortageSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    productPresentationId: uuidSchema,
    signalId: uuidSchema.nullable(),
    signalAt: isoInstantSchema.nullable(),
    determinedAt: isoInstantSchema.nullable(),
    identifiedAt: isoInstantSchema.nullable(),
    rule: m4ShortageRuleSchema.nullable(),
    anticipatedStartDate: isoDateSchema.nullable(),
    actualStartDate: isoDateSchema.nullable(),
    estimatedEndDate: isoDateSchema.nullable(),
    actualEndDate: isoDateSchema.nullable(),
    reasonCode: z.string().nullable(),
    reasonFr: z.string().nullable(),
    reasonEn: z.string().nullable(),
    tier3: z.boolean(),
    hpsReportId: z.string().nullable(),
    postedAt: isoInstantSchema.nullable(),
    /** Pièce jointe (`Attachment` de M0) de la preuve d'affichage, créée par M4. */
    postingEvidenceId: uuidSchema.nullable(),
    recallId: uuidSchema.nullable(),
    dismissJustification: z.string().nullable(),
    status: m4ShortageStatusSchema,
    updates: z.array(m4ShortageUpdateSchema),
    deadlines,
  })
  .strict();

/** Corps de `POST /shortages/{id}/dismiss`. */
export const m4ShortageDismissBodySchema = z
  .object({ justification: reasonSchema, esign: esignProofSchema })
  .strict();

/**
 * Preuve d'affichage sur le site des pénuries (n° HPS, capture téléversée). `postingEvidenceId` :
 * identifiant du **fichier** téléversé (`POST /api/v1/m0/files`) ; M4 en crée la pièce jointe
 * (`Attachment`, auditée), dont l'identifiant est rendu dans `postingEvidenceId` de la réponse.
 */
export const m4PostingBodySchema = z
  .object({
    hpsReportId: z.string().trim().min(1).max(40),
    postedAt: isoInstantSchema,
    postingEvidenceId: uuidSchema,
  })
  .strict();

/** Corps de `POST /shortages/{id}/updates`. */
export const m4ShortageUpdateCreateBodySchema = z
  .object({
    changeType: m4ShortageChangeTypeSchema,
    changeIdentifiedAt: isoInstantSchema,
    actualStartDate: isoDateSchema.optional(),
    estimatedEndDate: isoDateSchema.optional(),
    actualEndDate: isoDateSchema.optional(),
    reasonCode: z.string().trim().min(1).max(40).optional(),
    reasonFr: text().optional(),
    reasonEn: text().optional(),
  })
  .strict();

/** Corps de `POST /shortages/{id}/updates/{uid}/posting` (fichier téléversé, comme ci-dessus). */
export const m4ShortageUpdatePostingBodySchema = z
  .object({ postedAt: isoInstantSchema, postingEvidenceId: uuidSchema })
  .strict();

/** Requête de `GET /shortages/{id}/hps-payload`. */
export const m4HpsPayloadQuerySchema = z.object({ lang: z.enum(['fr', 'en']).default('fr') });

/** Champs a) à l) du site des pénuries, prêts à copier (C.01.014.9). */
export const m4HpsPayloadSchema = z
  .object({
    lang: z.enum(['fr', 'en']),
    fields: z.array(
      z
        .object({
          code: z.enum(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']),
          labelKey: z.string(),
          value: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

// ───────────────────────────── Cessations, absence de vente, demandes ─────────────────────────────

/** Corps de `POST /discontinuations` (décision signée `authored`). */
export const m4DiscontinuationCreateBodySchema = z
  .object({
    productPresentationId: uuidSchema,
    decisionAt: isoInstantSchema,
    discontinuationDate: isoDateSchema,
    reasonFr: text(),
    reasonEn: text(),
    esign: esignProofSchema,
  })
  .strict();

/** Cessation (`Discontinuation`). */
export const m4DiscontinuationSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    productPresentationId: uuidSchema,
    decisionAt: isoInstantSchema,
    discontinuationDate: isoDateSchema,
    reasonFr: z.string(),
    reasonEn: z.string(),
    hpsReportId: z.string().nullable(),
    postedAt: isoInstantSchema.nullable(),
    latestExpiryDate: isoDateSchema.nullable(),
    latestExpiryLot: z.string().nullable(),
    ministerNoticeSubmissionId: uuidSchema.nullable(),
    status: m4DiscontinuationStatusSchema,
    deadlines,
  })
  .strict();

/** Corps de `POST /discontinuations/{id}/minister-notice` (avis C.01.014.7, transmis par M6). */
export const m4MinisterNoticeBodySchema = z
  .object({
    documentVersionId: uuidSchema,
    latestExpiryDate: isoDateSchema,
    latestExpiryLot: z.string().trim().min(1).max(40),
  })
  .strict();

/** Ligne de `GET /no-sale-watch`. */
export const m4NoSaleWatchSchema = z
  .object({
    productPresentationId: uuidSchema,
    din: dinSchema,
    lastSaleAt: isoDateSchema.nullable(),
    periodEndAt: isoDateSchema.nullable(),
    noticeSubmissionId: uuidSchema.nullable(),
    resumedSaleAt: isoDateSchema.nullable(),
    deadline: deadlineViewSchema.nullable(),
  })
  .strict();

/** Corps de `POST /authority-requests`. */
export const m4AuthorityRequestCreateBodySchema = z
  .object({
    authority: m4RequestingAuthoritySchema,
    basis: m4AuthorityRequestBasisSchema,
    receivedAt: isoInstantSchema,
    /** Échéance fixée par l'autorité (forme `explicit`) ; calculée pour la RAMQ (24 h). */
    dueAt: isoInstantSchema.optional(),
    entityRef: z.string().trim().min(1).max(200).optional(),
    /**
     * Effets d'un avis du ministre (art. 60.0.5, 60.1 ; REQ-M4-034) : obligations et mesures
     * prises (texte sans PII). Exigé pour ces avis ; `dueAt` = fin prévue de l'avis.
     */
    effects: text().optional(),
  })
  .strict();

/** Demande d'une autorité (`AuthorityRequest`). */
export const m4AuthorityRequestSchema = z
  .object({
    id: uuidSchema,
    authority: m4RequestingAuthoritySchema,
    basis: m4AuthorityRequestBasisSchema,
    receivedAt: isoInstantSchema,
    dueAt: isoInstantSchema,
    entityRef: z.string().nullable(),
    responseDocVersionId: uuidSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    deadlines,
  })
  .strict();

/** Corps de `POST /authority-requests/{id}/respond`. */
export const m4AuthorityResponseBodySchema = z
  .object({
    /** Réponse générée depuis les stocks si absente. */
    documentVersionId: uuidSchema.optional(),
    productPresentationIds: z.array(uuidSchema).min(1).optional(),
  })
  .strict();

// ───────────────────────────── Incidents RSD ─────────────────────────────

/** Ligne d'un incident RSD. */
export const m4RsdIncidentLineSchema = z
  .object({
    substanceId: uuidSchema,
    lotId: uuidSchema.optional(),
    qtyUnits,
    qtyBase: m4QtyBaseSchema.optional(),
  })
  .strict();

/** Corps de `POST /rsd/incidents` (`knowledgeAt` = jour 0 ; antérieur à la création ⇒ motif). */
export const m4RsdIncidentCreateBodySchema = z
  .object({
    facilityLicenceId: uuidSchema,
    knowledgeAt: isoInstantSchema,
    agentDiscoveredAt: isoInstantSchema.optional(),
    agentPartnerId: uuidSchema.optional(),
    type: m4RsdIncidentTypeSchema.default('undetermined'),
    inTransit: z.boolean().optional(),
    carrierName: z.string().trim().min(1).max(120).optional(),
    trackingNumber: z.string().trim().min(1).max(80).optional(),
    /** Aucune PII de patient (REQ-M4-048). */
    description: text(),
    complaintId: uuidSchema.optional(),
    lines: z.array(m4RsdIncidentLineSchema).min(1),
    backdatedReason: reasonSchema.optional(),
  })
  .strict();

/** Incident RSD (`RsdIncident`). */
export const m4RsdIncidentSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    facilityLicenceId: uuidSchema,
    type: m4RsdIncidentTypeSchema,
    knowledgeAt: isoInstantSchema,
    agentDiscoveredAt: isoInstantSchema.nullable(),
    agentPartnerId: uuidSchema.nullable(),
    inTransit: z.boolean(),
    description: z.string(),
    explanation: z.string().nullable(),
    thresholdId: uuidSchema.nullable(),
    policeService: z.string().nullable(),
    policeFileNumber: z.string().nullable(),
    policeReportedAt: isoInstantSchema.nullable(),
    hcChannel: m4RsdHcChannelSchema.nullable(),
    hcReportedAt: isoInstantSchema.nullable(),
    hcReference: z.string().nullable(),
    submissionId: uuidSchema.nullable(),
    rootCause: z.string().nullable(),
    capaRef: z.string().nullable(),
    complaintId: uuidSchema.nullable(),
    status: m4RsdIncidentStatusSchema,
    closedAt: isoInstantSchema.nullable(),
    lines: z.array(m4RsdIncidentLineSchema),
    deadlines,
  })
  .strict();

/**
 * Corps de `POST /rsd/incidents/{id}/qualify`. `notApplicable` (INT-05 : aucun stock de Biomed
 * ni de son mandataire) exige une justification et une signature.
 */
export const m4RsdIncidentQualifyBodySchema = z
  .object({
    type: m4RsdIncidentTypeSchema,
    explanation: text().optional(),
    thresholdId: uuidSchema.optional(),
    /**
     * Quantité de l'opération (unités) : base du pourcentage d'une perte explicable ; sans elle,
     * le pourcentage n'est pas calculable et la perte est refusée (prudence ; décision
     * 2026-11-29-m4-routes-ajoutees §2).
     */
    operationQtyUnits: z.number().int().positive().optional(),
    notApplicable: z
      .object({ justification: reasonSchema, esign: esignProofSchema })
      .strict()
      .optional(),
  })
  .strict()
  .refine((b) => b.type !== 'explained_loss' || (b.explanation && b.thresholdId), {
    message: 'une perte explicable exige une explication et un seuil',
    path: ['explanation'],
  });

/** Corps de `POST /rsd/incidents/{id}/police-report`. */
export const m4PoliceReportBodySchema = z
  .object({
    policeService: z.string().trim().min(1).max(200),
    policeFileNumber: z.string().trim().min(1).max(80),
    reportedAt: isoInstantSchema,
  })
  .strict();

/** Corps de `POST /rsd/incidents/{id}/hc-report`. */
export const m4RsdHcReportBodySchema = z
  .object({
    hcChannel: m4RsdHcChannelSchema,
    hcReference: z.string().trim().min(1).max(80).optional(),
    reportedAt: isoInstantSchema.optional(),
    documentVersionId: uuidSchema,
  })
  .strict();

/** Corps de `POST /rsd/incidents/{id}/amend` et `/close`. */
export const m4RsdIncidentAmendBodySchema = z
  .object({
    explanation: text(),
    rootCause: text().optional(),
    capaRef: capaRef.optional(),
    esign: esignProofSchema,
  })
  .strict();

/** Corps de `POST /rsd/loss-thresholds`. */
export const m4LossThresholdBodySchema = z
  .object({
    scope: z.string().trim().min(1).max(200),
    productPresentationId: uuidSchema.optional(),
    maxPercent: z.number().min(0).max(100),
    maxUnits: z.number().int().nonnegative().optional(),
    justificationDocVersionId: uuidSchema,
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
    esign: esignProofSchema,
  })
  .strict();

/** Seuil de perte explicable (`Threshold`). */
export const m4LossThresholdSchema = m4LossThresholdBodySchema
  .omit({ esign: true })
  .extend({
    id: uuidSchema,
    approvedAt: isoInstantSchema.nullable(),
    productPresentationId: uuidSchema.nullable(),
    maxUnits: z.number().int().nonnegative().nullable(),
    validTo: isoDateSchema.nullable(),
  })
  .strict();

// ───────────────────────────── Inventaire et rapport mensuel ─────────────────────────────

/** Ligne d'inventaire physique. */
export const m4InventoryLineInputSchema = z
  .object({
    lotId: uuidSchema,
    location: m4StockLocationSchema,
    qtyPhysical: z.number().int().nonnegative(),
  })
  .strict();

/** Corps de `POST /rsd/physical-counts` (deux `Person` distinctes ; signatures). */
export const m4PhysicalCountBodySchema = z
  .object({
    facilityLicenceId: uuidSchema,
    asOf: isoInstantSchema,
    countedByPersonId: uuidSchema,
    verifiedByPersonId: uuidSchema,
    lines: z.array(m4InventoryLineInputSchema).min(1),
    esign: esignProofSchema,
  })
  .strict()
  .refine((b) => b.countedByPersonId !== b.verifiedByPersonId, {
    message: 'le vérificateur doit être distinct de la personne qui dénombre',
    path: ['verifiedByPersonId'],
  });

/** Inventaire signé (`InventorySnapshot`). */
export const m4InventorySnapshotSchema = z
  .object({
    id: uuidSchema,
    facilityLicenceId: uuidSchema.nullable(),
    asOf: isoInstantSchema,
    isPhysicalCount: z.boolean(),
    countedById: uuidSchema.nullable(),
    verifiedById: uuidSchema.nullable(),
    signedDocVersionId: uuidSchema.nullable(),
    lines: z.array(
      z
        .object({
          lotId: uuidSchema,
          location: m4StockLocationSchema,
          qtyTheoretical: z.number().int().nullable(),
          qtyPhysical: z.number().int().nullable(),
          qtyBase: m4QtyBaseSchema.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /rsd/monthly-reports/{period}/generate`. */
export const m4MonthlyReportGenerateBodySchema = z
  .object({ facilityLicenceId: uuidSchema, isFinal: z.boolean().optional() })
  .strict();

/** Ligne du rapport mensuel (quantités décimales en chaînes, 6 décimales). */
export const m4MonthlyReportLineSchema = z
  .object({
    substanceId: uuidSchema,
    productPresentationId: uuidSchema.nullable(),
    unit: m4ReportUnitSchema,
    opening: m4QtyBaseSchema,
    received: m4QtyBaseSchema,
    produced: m4QtyBaseSchema,
    sold: m4QtyBaseSchema,
    imported: m4QtyBaseSchema,
    exported: m4QtyBaseSchema,
    destroyed: m4QtyBaseSchema,
    used: m4QtyBaseSchema,
    explainedLosses: m4QtyBaseSchema,
    unexplainedOrTheft: m4QtyBaseSchema,
    closingTheoretical: m4QtyBaseSchema,
    physicalCount: m4QtyBaseSchema,
    variance: m4QtyBaseSchema,
    varianceIncidentIds: z.array(uuidSchema),
  })
  .strict();

/** Rapport mensuel RSD (`M4RsdMonthlyReport`). */
export const m4MonthlyReportSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    facilityLicenceId: uuidSchema,
    period: m4PeriodSchema,
    isFinal: z.boolean(),
    isNil: z.boolean(),
    version: z.number().int().positive(),
    revisionOfId: uuidSchema.nullable(),
    sourceBatchIds: z.array(uuidSchema),
    physicalCountId: uuidSchema.nullable(),
    templateVersion: z.string(),
    documentVersionId: uuidSchema.nullable(),
    deadlineId: uuidSchema.nullable(),
    submissionId: uuidSchema.nullable(),
    submittedAt: isoInstantSchema.nullable(),
    status: m4MonthlyReportStatusSchema,
    lines: z.array(m4MonthlyReportLineSchema),
  })
  .strict();

/** Corps de `POST /rsd/monthly-reports/{id}/revise`. */
export const m4MonthlyReportReviseBodySchema = z
  .object({ reason: reasonSchema, discoveredAt: isoInstantSchema, esign: esignProofSchema })
  .strict();

/** Requête de `GET /rsd/registers/{kind}`. */
export const m4RegisterQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  facilityLicenceId: uuidSchema.optional(),
  format: z.enum(['csv', 'pdf']).default('csv'),
});

// ───────────────────────────── Destructions ─────────────────────────────

/** Ligne d'une destruction. */
export const m4DestructionLineSchema = z
  .object({
    lotId: uuidSchema,
    qtyUnits,
    qtyBase: m4QtyBaseSchema.optional(),
    marketValueCad: z
      .string()
      .regex(/^\d{1,12}(\.\d{1,2})?$/)
      .optional(),
    origin: m4DestructionOriginSchema,
    returnId: uuidSchema.optional(),
    recallId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /rsd/destructions` (planification). */
export const m4DestructionCreateBodySchema = z
  .object({
    facilityLicenceId: uuidSchema,
    mode: m4DestructionModeSchema,
    vendorPartnerId: uuidSchema.optional(),
    method: text(500),
    plannedAt: isoInstantSchema,
    lines: z.array(m4DestructionLineSchema).min(1),
  })
  .strict()
  .refine((b) => b.mode === 'onsite' || b.vendorPartnerId !== undefined, {
    message: 'un fournisseur est requis hors site',
    path: ['vendorPartnerId'],
  });

/** Corps de `POST /rsd/destructions/{id}/request` (demande signée `authored`, transmise par M6). */
export const m4DestructionRequestBodySchema = z
  .object({
    requestDocVersionId: uuidSchema,
    /** Personne désignée RQ ou RQS qui signe la demande (§4, contrôle 1). */
    signerPersonId: uuidSchema.optional(),
    esign: esignProofSchema,
  })
  .strict();

/** Corps de `POST /rsd/destructions/{id}/authorization`. */
export const m4DestructionAuthorizationBodySchema = z
  .object({
    decision: z.enum(['authorized', 'refused']),
    hcAuthorizationRef: z.string().trim().min(1).max(80).optional(),
    decidedAt: isoInstantSchema,
    attachmentId: uuidSchema,
  })
  .strict();

/** Corps de `POST /rsd/destructions/{id}/perform` (témoins distincts, non exécutants). */
export const m4DestructionPerformBodySchema = z
  .object({
    performedAt: isoInstantSchema,
    performerPersonId: uuidSchema,
    witness1PersonId: uuidSchema,
    witness2PersonId: uuidSchema.optional(),
    /** Témoin du fournisseur hors site (art. 72) : désignation de fonction, sans nom. */
    vendorWitnessRole: z.string().trim().min(1).max(120).optional(),
    qpPresentPersonId: uuidSchema.optional(),
  })
  .strict()
  .refine(
    (b) =>
      b.witness1PersonId !== b.performerPersonId &&
      b.witness2PersonId !== b.performerPersonId &&
      b.witness1PersonId !== b.witness2PersonId,
    { message: 'témoins distincts entre eux et de l’exécutant', path: ['witness1PersonId'] },
  );

/** Corps de `POST /rsd/destructions/{id}/declaration` (signatures `witnessed`). */
export const m4DestructionDeclarationBodySchema = z
  .object({
    declarationDocVersionId: uuidSchema,
    /** Signature manuscrite numérisée (pièce jointe ; exigée par `RSD_WET_INK_DESTRUCTION`, QO-33). */
    wetInkAttachmentId: uuidSchema.optional(),
    esign: esignProofSchema,
  })
  .strict();

/** Destruction (`Destruction`). */
export const m4DestructionSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    facilityLicenceId: uuidSchema,
    mode: m4DestructionModeSchema,
    vendorPartnerId: uuidSchema.nullable(),
    method: z.string(),
    plannedAt: isoInstantSchema,
    requestDocVersionId: uuidSchema.nullable(),
    requestSubmissionId: uuidSchema.nullable(),
    hcAuthorizationRef: z.string().nullable(),
    authorizedAt: isoInstantSchema.nullable(),
    performedAt: isoInstantSchema.nullable(),
    witness1PersonId: uuidSchema.nullable(),
    witness2PersonId: uuidSchema.nullable(),
    qpPresentPersonId: uuidSchema.nullable(),
    declarationDocVersionId: uuidSchema.nullable(),
    status: m4DestructionStatusSchema,
    lines: z.array(m4DestructionLineSchema),
    deadlines,
  })
  .strict();

// ───────────────────────────── Retours et commandes écrites ─────────────────────────────

/** Ligne d'un retour. */
export const m4ReturnLineSchema = z
  .object({
    lotId: uuidSchema,
    qtyDeclared: qtyUnits,
    qtyReceived: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Corps de `POST /returns`. */
export const m4ReturnCreateBodySchema = z
  .object({
    type: m4ReturnTypeSchema,
    customerId: uuidSchema,
    recallId: uuidSchema.optional(),
    controlled: z.boolean(),
    lines: z.array(m4ReturnLineSchema).min(1),
  })
  .strict();

/** Corps de `POST /returns/{id}/authorize` (commande écrite obligatoire si `controlled`). */
export const m4ReturnAuthorizeBodySchema = z
  .object({
    authorizationNo: z.string().trim().min(1).max(40),
    writtenOrderId: uuidSchema.optional(),
  })
  .strict();

/** Corps de `POST /returns/{id}/receive` (présence du RQ, art. 53 ; emballage intact, art. 65). */
export const m4ReturnReceiveBodySchema = z
  .object({
    receivedAt: isoInstantSchema,
    qpPresentPersonId: uuidSchema.optional(),
    tamperEvident: z.boolean(),
    lines: z
      .array(z.object({ lotId: uuidSchema, qtyReceived: z.number().int().nonnegative() }).strict())
      .min(1),
  })
  .strict();

/** Corps de `POST /returns/{id}/qa-decision` (signature `approved`). */
export const m4ReturnQaDecisionBodySchema = z
  .object({
    qaEvaluation: text(),
    disposition: m4ReturnDispositionSchema,
    esign: esignProofSchema,
  })
  .strict();

/** Retour (`Return`). */
export const m4ReturnSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    type: m4ReturnTypeSchema,
    customerId: uuidSchema,
    recallId: uuidSchema.nullable(),
    controlled: z.boolean(),
    writtenOrderId: uuidSchema.nullable(),
    authorizationNo: z.string().nullable(),
    receivedAt: isoInstantSchema.nullable(),
    qpPresentPersonId: uuidSchema.nullable(),
    tamperEvident: z.boolean().nullable(),
    qaEvaluation: z.string().nullable(),
    qaDecisionAt: isoInstantSchema.nullable(),
    disposition: m4ReturnDispositionSchema.nullable(),
    status: m4ReturnStatusSchema,
    lines: z.array(
      z
        .object({
          lotId: uuidSchema,
          qtyDeclared: qtyUnits,
          qtyReceived: z.number().int().nonnegative().nullable(),
          discrepancy: z.number().int().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /written-orders`. */
export const m4WrittenOrderBodySchema = z
  .object({
    counterpartyId: uuidSchema,
    basis: m4WrittenOrderBasisSchema,
    forDestruction: z.boolean(),
    orderDate: isoDateSchema,
    signedByPersonId: uuidSchema,
    lines: z.array(z.object({ lotId: uuidSchema, qtyUnits }).strict()).min(1),
    esign: esignProofSchema,
  })
  .strict();

/** Commande écrite (`WrittenOrder`) ; le PDF est la version de document signée. */
export const m4WrittenOrderSchema = z
  .object({
    id: uuidSchema,
    number: m4NumberSchema,
    counterpartyId: uuidSchema,
    basis: m4WrittenOrderBasisSchema,
    forDestruction: z.boolean(),
    orderDate: isoDateSchema,
    signedByPersonId: uuidSchema,
    documentVersionId: uuidSchema,
    retentionUntil: isoDateSchema,
  })
  .strict();

// ───────────────────────────── Tableau de bord ─────────────────────────────

/** Requête de `GET /dashboard`. */
export const m4DashboardQuerySchema = z.object({
  facilityLicenceId: uuidSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

/** Indicateurs du tableau de bord (§9) : compteurs nommés, sans PII. */
export const m4DashboardSchema = z
  .object({
    generatedAt: isoInstantSchema,
    indicators: z.array(
      z
        .object({
          key: z.string().regex(/^[a-z][a-z0-9_.]*$/),
          value: z.number(),
          status: z.enum(['ok', 'warning', 'critical']),
        })
        .strict(),
    ),
    openDeadlines: z.array(deadlineViewSchema),
  })
  .strict();

// ───────────────────────────── File de travail (lot M4-20, route ajoutée) ─────────────────────────────

/** Nature d'un dossier de M4 dans la file de travail. */
export const m4WorkItemKindSchema = z.enum(['recall', 'shortage', 'complaint', 'rsd_incident']);

/**
 * Dossier de la file de travail (`GET /work-items`) : état, prochaine échéance (compte à rebours à
 * la minute pour les règles en heures), responsable (rôle) et prochaine action.
 */
export const m4WorkItemSchema = z
  .object({
    kind: m4WorkItemKindSchema,
    id: uuidSchema,
    number: m4NumberSchema,
    status: z.string(),
    nextAction: z.string().regex(/^[a-z][a-z0-9_]*$/),
    ownerRole: z.string(),
    deadline: z
      .object({
        rule: z.string(),
        dueAt: isoInstantSchema,
        status: z.string(),
        /** Règle en heures : compte à rebours affiché à la minute. */
        hourly: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict();

/** Réponse de `GET /work-items`. */
export const m4WorkItemListSchema = z.object({ items: z.array(m4WorkItemSchema) }).strict();

// ───────────────────────────── Routes ajoutées (décision 2026-11-29-m4-routes-ajoutees) ─────────────────────────────

/** Langue d'un document prérempli (`?lang=fr|en`, défaut `fr`). */
export const m4LangQuerySchema = z.object({ lang: z.enum(['fr', 'en']).optional() }).strict();

/** Document prérempli (gabarit M4 rendu : titre et texte dans la langue choisie). */
export const m4RenderedDocumentSchema = z.object({ title: z.string(), text: z.string() }).strict();

/**
 * Corps d'un défi de signature (`…/challenge`) : le corps de l'action signée, sans `esign`.
 * L'instantané signé est recalculé côté serveur à partir de ce corps et de l'enregistrement.
 */
export const m4ChallengeBodySchema = z.record(z.string(), z.unknown());

/** Paramètres de `/rsd/monthly-reports/{id}/lines/{lineId}/incident`. */
export const m4MonthlyLineParamsSchema = z.object({ id: uuidSchema, lineId: uuidSchema }).strict();

/** Paramètres d'une action à défi (`/{id}/{action}/challenge`). */
export const m4ActionChallengeParamsSchema = z
  .object({ id: uuidSchema, action: z.string().regex(/^[a-z_]+$/) })
  .strict();

/** Paramètre du jeton d'accusé public (32 caractères aléatoires ; aucune PII). */
export const m4AckTokenParamsSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{32}$/) })
  .strict();

/** Corps de `POST /complaints/{id}/capa`. */
export const m4ComplaintCapaBodySchema = z.object({ rootCause: text(), capaRef }).strict();

/** Corps de `POST /recalls/{id}/communications` (FR et EN exigées pour la copie prélancement). */
export const m4RecallCommunicationBodySchema = z
  .object({
    audience: z.string().trim().min(1).max(64),
    language: z.enum(['fr', 'en']),
    documentVersionId: uuidSchema,
  })
  .strict();

/** Corps de `POST /recalls/{id}/phone-notice` (avis téléphonique d'un type I, QO-41). */
export const m4PhoneNoticeBodySchema = z.object({ at: isoInstantSchema }).strict();

/** Corps de `POST /recalls/{id}/final-report`. */
export const m4FinalReportBodySchema = z.object({ documentVersionId: uuidSchema }).strict();

/** Réponse de `POST /recalls/{id}/final-report`. */
export const m4FinalReportCreatedSchema = z
  .object({ reportId: uuidSchema, submissionId: uuidSchema })
  .strict();

/** Corps de l'accusé public d'un destinataire (`POST /recall-acks/{token}` ; aucune PII). */
export const m4RecallAckBodySchema = z
  .object({
    response: z.string().trim().max(64).optional(),
    qtyReportedOnHand: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Corps de `POST /rsd/monthly-reports/{id}/lines/{lineId}/incident`. */
export const m4MonthlyLineIncidentBodySchema = z.object({ incidentId: uuidSchema }).strict();

/** Corps de `POST /stakeholder-notices` (REQ-M4-035 : avis RAMQ et clients, par prudence). */
export const m4StakeholderNoticeBodySchema = z
  .object({
    entityType: z.enum(['shortage', 'discontinuation', 'recall']),
    entityId: uuidSchema,
    /** Avis (gabarit M4 livré) en version figée. */
    documentVersionId: uuidSchema,
  })
  .strict();

/** Réponse de `POST /stakeholder-notices`. */
export const m4StakeholderNoticeResultSchema = z
  .object({
    ramqSubmissionId: uuidSchema.nullable(),
    replayed: z.boolean(),
    taskIds: z.array(uuidSchema),
  })
  .strict();

// ───────────────────────────── Tâches du travailleur (lot M4-24) ─────────────────────────────

/** Destinataire avisé sans accusé (identifiants seulement ; aucune PII). */
export const m4JobPendingConsigneeSchema = z
  .object({
    recallId: uuidSchema,
    consigneeId: uuidSchema,
    notifiedAt: isoInstantSchema,
    followUpCount: z.number().int().nonnegative(),
  })
  .strict();

/** Corps de `POST /jobs/recall-follow-ups`. */
export const m4JobFollowUpBodySchema = z
  .object({
    recallId: uuidSchema,
    consigneeId: uuidSchema,
    at: isoInstantSchema,
    /** Rang de la relance attendu (idempotence : ignoré si déjà fait). */
    rank: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Corps de `POST /jobs/shortage-forecast`. */
export const m4JobForecastBodySchema = z
  .object({ productPresentationId: uuidSchema, today: isoDateSchema })
  .strict();

/** Corps de `POST /jobs/rsd-monthly/month-end-count`. */
export const m4JobMonthEndBodySchema = z
  .object({ facilityLicenceId: uuidSchema, day: isoDateSchema })
  .strict();

/** Corps de `POST /jobs/rsd-monthly/draft`. */
export const m4JobDraftBodySchema = z
  .object({ facilityLicenceId: uuidSchema, period: m4PeriodSchema })
  .strict();
