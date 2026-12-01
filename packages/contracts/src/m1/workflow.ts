/**
 * DTO des messages E2B et de leur soumission, des suivis, des doublons, des RSI, de MedDRA, des
 * ententes et échanges avec les partenaires et des défis de signature (`/api/v1/m1/…`, M1 §7).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { csvQuery } from '../api/m0/schemas.js';
import { esignProofSchema, signatureChallengeSchema } from '../esign.js';
import {
  ackBatchCodeSchema,
  ackMessageCodeSchema,
  destinationSchema,
  duplicateDecisionSchema,
  e2bFormatSchema,
  EXCHANGE_FORMATS,
  EXCHANGE_METHODS,
  exchangeDirectionSchema,
  FOLLOW_UP_CHANNELS,
  followUpStatusSchema,
  messageStatusSchema,
  RECONCILIATION_FREQUENCIES,
  SDEA_DAY_TYPES,
  versionKindSchema,
} from './enums.js';
import {
  caseNumberSchema,
  meddraCodeSchema,
  meddraVersionSchema,
  messageProfileSchema,
  shortCodeSchema,
  versionNoSchema,
} from './pii.js';
import { NULLIFICATION_REASON_CODES } from './case.js';

// ───────────────────────────── Messages E2B ─────────────────────────────

/** Résultat d'une règle de validation (XSD, ICH, Santé Canada) : sans PII. */
export const validationRuleResultSchema = z
  .object({
    ruleId: z.string().min(1).max(100),
    severity: z.enum(['error', 'warning', 'info']),
    path: z.string().max(300),
    /** Message générique de la règle (jamais la valeur fautive). */
    message: z.string().max(500),
  })
  .strict();

/** Corps de `POST /cases/{id}/versions/{v}/messages`. */
export const messageGenerateBodySchema = z
  .object({ destination: destinationSchema, partnerId: uuidSchema.optional() })
  .strict()
  .refine((b) => b.destination !== 'LICENSOR' || b.partnerId !== undefined, {
    message: 'partnerId obligatoire pour un concédant',
    path: ['partnerId'],
  });

/** Accusé de réception rapproché d'un message. */
export const ackViewSchema = z
  .object({
    id: uuidSchema,
    receivedAt: isoInstantSchema,
    batchCode: ackBatchCodeSchema,
    messageCode: ackMessageCodeSchema.optional(),
    receiverLocalNo: z.string().max(50).optional(),
    errorCount: z.number().int().nonnegative(),
    reconciled: z.boolean(),
    ackAttachmentId: uuidSchema,
  })
  .strict();

/** Métadonnées d'un message E2B (`GET /messages/{id}`). */
export const messageViewSchema = z
  .object({
    id: uuidSchema,
    caseId: uuidSchema,
    caseNumber: caseNumberSchema,
    versionNo: versionNoSchema,
    destination: destinationSchema,
    partnerId: uuidSchema.optional(),
    format: e2bFormatSchema,
    profile: messageProfileSchema,
    batchNumber: z.string().min(1).max(100),
    messageNumber: z.string().min(1).max(100),
    senderId: z.string().max(100),
    receiverId: z.string().max(100),
    reportKind: versionKindSchema,
    xmlAttachmentId: uuidSchema.optional(),
    xmlSha256: sha256HexSchema.optional(),
    xsdValid: z.boolean().optional(),
    ruleResults: z.array(validationRuleResultSchema),
    errorCount: z.number().int().nonnegative(),
    status: messageStatusSchema,
    submissionSignatureId: uuidSchema.optional(),
    submissionId: uuidSchema.optional(),
    sentAt: isoInstantSchema.optional(),
    supersededById: uuidSchema.optional(),
    generatedById: uuidSchema,
    generatedAt: isoInstantSchema,
    acks: z.array(ackViewSchema),
  })
  .strict();
/** Métadonnées d'un message. */
export type MessageView = z.infer<typeof messageViewSchema>;

/** Corps de `POST /messages/{id}/submit` : signature `submitted` unique (INT-04). */
export const messageSubmitBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Réponse de `POST /messages/{id}/submit` (après `POST /api/v1/m6/submissions`, INT-02). */
export const messageSubmitResultSchema = z
  .object({ submissionId: uuidSchema, signatureId: uuidSchema, deadlineId: uuidSchema.optional() })
  .strict();

// ───────────────────────────── Défis de signature (hors versions de cas) ─────────────────────────────

/**
 * Défis de signature des actions signées de M1 autres que la revue ou l'approbation d'une
 * version : l'instantané canonique est calculé par M1 côté serveur (DC-M0-ESIGN) à partir de la
 * cible désignée par le chemin ; le corps ne porte que ce qui sera signé en plus.
 */
/** Corps de `POST /cases/{id}/nullify/sign-challenge`. */
export const nullifySignChallengeBodySchema = z
  .object({ reasonCode: z.enum(NULLIFICATION_REASON_CODES), masterCaseId: uuidSchema.optional() })
  .strict();

/** Défi de signature renvoyé (schéma du socle). */
export const m1SignChallengeResultSchema = signatureChallengeSchema;

// ───────────────────────────── Suivis ─────────────────────────────

/** Corps de `POST /cases/{id}/follow-ups` (gabarit, questions, canal). */
export const followUpCreateBodySchema = z
  .object({
    reporterId: uuidSchema.optional(),
    channel: z.enum(FOLLOW_UP_CHANNELS),
    templateKey: shortCodeSchema,
    /** Codes de questions du gabarit (aucun texte libre sur le patient). */
    questionCodes: z.array(shortCodeSchema).min(1).max(50),
    language: z.enum(['fr', 'en']),
    plannedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue d'une demande de suivi. */
export const followUpViewSchema = z
  .object({
    id: uuidSchema,
    caseId: uuidSchema,
    attemptNo: z.number().int().positive(),
    channel: z.enum(FOLLOW_UP_CHANNELS),
    questionCodes: z.array(shortCodeSchema),
    documentVersionId: uuidSchema.optional(),
    plannedAt: isoInstantSchema,
    sentAt: isoInstantSchema.optional(),
    dueAt: isoInstantSchema.optional(),
    answeredAt: isoInstantSchema.optional(),
    status: followUpStatusSchema,
    stopReason: z.string().max(2000).optional(),
  })
  .strict();

/** Corps de `PATCH /follow-ups/{id}` : réponse reçue, envoi, sans réponse ou arrêt motivé. */
export const followUpUpdateBodySchema = z
  .object({
    status: z.enum(['sent', 'answered', 'no_answer', 'closed']),
    at: isoInstantSchema,
    /** Arrêt justifié (REQ-M1-014). */
    stopReason: reasonSchema.optional(),
    responseAttachmentId: uuidSchema.optional(),
  })
  .strict()
  .refine((b) => b.status !== 'closed' || b.stopReason !== undefined, {
    message: 'motif obligatoire pour arrêter le suivi',
    path: ['stopReason'],
  });

// ───────────────────────────── Doublons ─────────────────────────────

/** Chaîne de requête de `GET /duplicates`. */
export const duplicateListQuerySchema = pageRequestQuerySchema.extend({
  decision: csvQuery(duplicateDecisionSchema).optional(),
});

/** Vue d'un candidat doublon (comparaison sans PII : score et règles). */
export const duplicateCandidateViewSchema = z
  .object({
    id: uuidSchema,
    intakeId: uuidSchema.optional(),
    caseAId: uuidSchema.optional(),
    caseBId: uuidSchema,
    score: z.number().min(0).max(100),
    ruleHits: z.array(shortCodeSchema),
    decision: duplicateDecisionSchema,
    masterCaseId: uuidSchema.optional(),
    decidedById: uuidSchema.optional(),
    decidedAt: isoInstantSchema.optional(),
    rationale: z.string().max(2000).optional(),
  })
  .strict();

/** Corps de `POST /duplicates/{id}/decision` (décision à deux personnes pour une fusion). */
export const duplicateDecisionBodySchema = z
  .object({
    decision: z.enum(['duplicate', 'not_duplicate', 'followup_of']),
    masterCaseId: uuidSchema.optional(),
    rationale: reasonSchema,
  })
  .strict()
  .refine((b) => b.decision === 'not_duplicate' || b.masterCaseId !== undefined, {
    message: 'cas principal obligatoire',
    path: ['masterCaseId'],
  });

// ───────────────────────────── RSI (monographies) ─────────────────────────────

/** Terme d'une RSI (PT listé). */
export const rsiTermSchema = z
  .object({
    ptCode: meddraCodeSchema,
    qualifier: z.string().max(500).optional(),
    fatalListed: z.boolean().default(false),
  })
  .strict();

/** Chaîne de requête de `GET /rsi`. */
export const rsiListQuerySchema = pageRequestQuerySchema.extend({
  productId: uuidSchema.optional(),
  effectiveAt: isoInstantSchema.optional(),
});

/** Corps de `POST /rsi` : monographie (DocumentVersion) d'un produit. */
export const rsiCreateBodySchema = z
  .object({
    productId: uuidSchema,
    documentVersionId: uuidSchema,
    effectiveFrom: isoInstantSchema,
    effectiveTo: isoInstantSchema.optional(),
    meddraVersion: meddraVersionSchema,
    terms: z.array(rsiTermSchema).max(5000).default([]),
  })
  .strict();

/** Corps de `PUT /rsi/{id}/terms` (remplacement de la liste, tant que la RSI n'est pas approuvée). */
export const rsiTermsPutBodySchema = z
  .object({ terms: z.array(rsiTermSchema).max(5000), reason: reasonSchema.optional() })
  .strict();

/** Corps de `POST /rsi/{id}/activate` (signature `approved`). */
export const rsiActivateBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Vue d'une RSI. */
export const rsiViewSchema = z
  .object({
    id: uuidSchema,
    productId: uuidSchema,
    documentVersionId: uuidSchema,
    effectiveFrom: isoInstantSchema,
    effectiveTo: isoInstantSchema.optional(),
    meddraVersion: meddraVersionSchema,
    terms: z.array(rsiTermSchema),
    approvedSignatureId: uuidSchema.optional(),
  })
  .strict();

// ───────────────────────────── MedDRA ─────────────────────────────

/** Chaîne de requête de `GET /meddra/search`. */
export const meddraSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(200),
  lang: z.enum(['en', 'fr']).default('en'),
  version: meddraVersionSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Résultat de recherche MedDRA (LLT → PT → SOC primaire). */
export const meddraSearchHitSchema = z
  .object({
    version: meddraVersionSchema,
    lltCode: meddraCodeSchema,
    lltName: z.string().max(200),
    current: z.boolean(),
    ptCode: meddraCodeSchema,
    ptName: z.string().max(200),
    primarySocCode: meddraCodeSchema,
    primarySocName: z.string().max(200),
  })
  .strict();

/** Corps de `POST /meddra/versions` : ZIP MSSO déjà téléversé. */
export const meddraVersionLoadBodySchema = z
  .object({
    version: meddraVersionSchema,
    fileIds: z.array(uuidSchema).min(1).max(4),
    languages: z.array(z.enum(['en', 'fr'])).min(1),
    releasedAt: isoDateSchema,
  })
  .strict();

/** Vue d'une version MedDRA. */
export const meddraVersionViewSchema = z
  .object({
    version: meddraVersionSchema,
    languages: z.array(z.enum(['en', 'fr'])),
    releasedAt: isoDateSchema,
    loadedAt: isoInstantSchema,
    filesSha256: z.array(sha256HexSchema),
    active: z.boolean(),
    activatedSignatureId: uuidSchema.optional(),
  })
  .strict();

/** Paramètre `{version}`. */
export const meddraVersionParamsSchema = z.object({ version: meddraVersionSchema });

/** Corps de `POST /meddra/versions/{version}/activate`. */
export const meddraActivateBodySchema = z.object({ esign: esignProofSchema }).strict();

/** Réponse de l'activation : rapport d'impact (comptes, sans PII). */
export const meddraActivationResultSchema = z
  .object({
    version: meddraVersionSchema,
    previousVersion: meddraVersionSchema.optional(),
    impact: z
      .object({
        nonCurrentLltCount: z.number().int().nonnegative(),
        affectedOpenCaseCount: z.number().int().nonnegative(),
        affectedRsiCount: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();

// ───────────────────────────── Partenaires : entente, échanges, réconciliation ─────────────────────────────

/** Paramètre `{id}` d'un partenaire. */
export const partnerParamsSchema = z.object({ id: uuidSchema });

/** Conditions d'échange d'une entente de PV (`IcsrSdeaTerms`, REQ-M1-017). */
export const sdeaTermsSchema = z
  .object({
    agreementDocumentId: uuidSchema,
    effectiveFrom: isoInstantSchema,
    effectiveTo: isoInstantSchema.optional(),
    productIds: z.array(uuidSchema).max(500),
    inboundSeriousDays: z.number().int().positive().max(90),
    inboundNonSeriousDays: z.number().int().positive().max(365),
    outboundSeriousDays: z.number().int().positive().max(90),
    outboundNonSeriousDays: z.number().int().positive().max(365),
    dayType: z.enum(SDEA_DAY_TYPES).default('calendar'),
    exchangeFormat: z.enum(EXCHANGE_FORMATS),
    literatureOwner: z.enum(['biomed', 'partner']),
    foreignCasesScope: z.string().min(1).max(2000),
    reconciliationFrequency: z.enum(RECONCILIATION_FREQUENCIES),
    hcSubmitter: z.literal('biomed').default('biomed'),
  })
  .strict();

/** Corps de `POST /partners/{id}/sdea-terms/sign-challenge` : conditions à signer. */
export const sdeaTermsSignChallengeBodySchema = z.object({ terms: sdeaTermsSchema }).strict();

/** Corps de `PUT /partners/{id}/sdea-terms` (signé par `pv_head`). */
export const sdeaTermsPutBodySchema = z
  .object({ terms: sdeaTermsSchema, esign: esignProofSchema })
  .strict();

/** Vue des conditions d'une entente. */
export const sdeaTermsViewSchema = sdeaTermsSchema
  .extend({ id: uuidSchema, partnerId: uuidSchema, signatureId: uuidSchema.optional() })
  .strict();

/** Corps de `POST /cases/{id}/exchanges`. */
export const partnerExchangeCreateBodySchema = z
  .object({
    partnerId: uuidSchema,
    direction: exchangeDirectionSchema,
    method: z.enum(EXCHANGE_METHODS),
    versionNo: versionNoSchema.optional(),
    partnerCaseNo: z.string().max(100).optional(),
    partnerAwareAt: isoInstantSchema.optional(),
    exchangedAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue d'un échange. */
export const partnerExchangeViewSchema = z
  .object({
    id: uuidSchema,
    partnerId: uuidSchema,
    caseId: uuidSchema,
    versionNo: versionNoSchema.optional(),
    direction: exchangeDirectionSchema,
    partnerCaseNo: z.string().max(100).optional(),
    partnerAwareAt: isoInstantSchema.optional(),
    dueAt: isoInstantSchema.optional(),
    exchangedAt: isoInstantSchema.optional(),
    method: z.enum(EXCHANGE_METHODS),
    messageId: uuidSchema.optional(),
    acknowledgedAt: isoInstantSchema.optional(),
    lateDays: z.number().int().optional(),
  })
  .strict();

/** Corps de `POST /partners/{id}/reconciliations` : période + liste du partenaire (CSV téléversé). */
export const reconciliationCreateBodySchema = z
  .object({ periodStart: isoDateSchema, periodEnd: isoDateSchema, partnerListFileId: uuidSchema })
  .strict()
  .refine((b) => b.periodStart <= b.periodEnd, {
    message: 'période invalide',
    path: ['periodEnd'],
  });

/** Résultat de réconciliation : écarts (identifiants de cas seulement). */
export const reconciliationResultSchema = z
  .object({
    id: uuidSchema,
    partnerId: uuidSchema,
    periodStart: isoDateSchema,
    periodEnd: isoDateSchema,
    biomedCount: z.number().int().nonnegative(),
    partnerCount: z.number().int().nonnegative(),
    discrepancies: z.array(
      z
        .object({
          partnerCaseNo: z.string().max(100).optional(),
          caseNumber: caseNumberSchema.optional(),
          issue: z.enum(['missing_at_biomed', 'missing_at_partner', 'late', 'data_mismatch']),
        })
        .strict(),
    ),
    status: z.enum(['open', 'resolved']),
    documentVersionId: uuidSchema.optional(),
  })
  .strict();

/** ACK reçu par le consommateur interne de `submission.e2b.ack_received` (après lecture du fichier). */
export const ackReconciliationSchema = z
  .object({
    submissionId: uuidSchema,
    icsrMessageId: uuidSchema,
    ackFileId: uuidSchema,
    batchCode: ackBatchCodeSchema,
    messageCode: ackMessageCodeSchema.optional(),
    hcOfficialReceiptAt: isoInstantSchema.optional(),
  })
  .strict();
