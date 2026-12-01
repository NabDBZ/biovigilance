/**
 * Événements publiés par M6 (préfixe `submission`, `M6_soumissions.md` §8 et
 * `04_registres_transverses.md` §3.3), `schemaVersion` 1, charges utiles strictes et sans PII
 * (identifiants, codes, dates). Le détail se lit par l'API de M6 avec ses permissions.
 *
 * Règles d'intégration : une `Submission` naît de `POST /api/v1/m6/submissions` (INT-02), jamais
 * d'un événement ; à `submission.receipt.confirmed`, le **module propriétaire** de l'échéance
 * amont appelle `deadlines.markMet` avec `metAt` dérivé de `hcOfficialReceiptAt` (INT-03).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, sha256HexSchema, uuidSchema } from '../common.js';
import { submissionAuthoritySchema, submissionChannelSchema } from '../enums.js';
import {
  m6AckTypeSchema,
  m6CertificatePurposeSchema,
  m6DeliveryModeSchema,
  m6DossierFormatSchema,
  m6E2bAckCodeSchema,
  m6EnrollmentKindSchema,
  m6EnrollmentStatusSchema,
  m6EnvironmentSchema,
  m6SubmissionSourceModuleSchema,
} from '../m6/enums.js';
import { defineEvent } from './define.js';

const v1 = { schemaVersion: 1, owner: 'm6' } as const;
const count = z.number().int().nonnegative();
const sourceRef = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/#-]*$/);
const errorCode = z.string().regex(/^[A-Z0-9][A-Z0-9_.-]{0,99}$/, 'code technique (sans PII)');

// ───────────────────────────── Demande ─────────────────────────────

/** Demande de soumission reçue par `POST /api/v1/m6/submissions` (INT-02). */
export const submissionRequestReceived = defineEvent({
  ...v1,
  name: 'submission.request.received',
  payload: z
    .object({
      submissionId: uuidSchema,
      authority: submissionAuthoritySchema,
      sourceModule: m6SubmissionSourceModuleSchema,
      sourceRef,
      deadlineId: uuidSchema.optional(),
    })
    .strict(),
});

// ───────────────────────────── Paquets ─────────────────────────────

const packagePayload = z
  .object({
    packageId: uuidSchema,
    submissionId: uuidSchema,
    packageVersion: z.number().int().positive(),
    errorCount: count.optional(),
    warningCount: count.optional(),
    archiveSha256: sha256HexSchema.optional(),
  })
  .strict();

/** Paquet assemblé (arborescence, archives, manifeste). */
export const submissionPackageAssembled = defineEvent({
  ...v1,
  name: 'submission.package.assembled',
  payload: packagePayload,
});

/** Paquet validé (aucune erreur ; avertissements acceptés). */
export const submissionPackageValidated = defineEvent({
  ...v1,
  name: 'submission.package.validated',
  payload: packagePayload,
});

/** Validation avant envoi en échec (au moins une erreur). */
export const submissionPackageValidationFailed = defineEvent({
  ...v1,
  name: 'submission.package.validation_failed',
  payload: packagePayload,
});

/** Manifeste du paquet signé `submitted` : paquet immuable (WORM, INT-04). */
export const submissionPackageSigned = defineEvent({
  ...v1,
  name: 'submission.package.signed',
  payload: packagePayload,
});

// ───────────────────────────── Transmissions ─────────────────────────────

const transmissionPayload = z
  .object({
    transmissionId: uuidSchema,
    submissionId: uuidSchema,
    channel: submissionChannelSchema,
    mode: m6DeliveryModeSchema,
    environment: m6EnvironmentSchema,
    attempt: z.number().int().positive(),
    sentAt: isoInstantSchema.optional(),
    errorCode: errorCode.optional(),
  })
  .strict();

/** Transmission mise en file (une seule en vol par dossier, REQ-M6-010). */
export const submissionTransmissionQueued = defineEvent({
  ...v1,
  name: 'submission.transmission.queued',
  payload: transmissionPayload,
});

/**
 * Transmission envoyée (`sentAt` prouvé : HTTP 2xx AS2, ou envoi manuel consigné en mode
 * paquet). Pour un canal sans accusé, `sentAt` est la preuve de respect (INT-03).
 */
export const submissionTransmissionSent = defineEvent({
  ...v1,
  name: 'submission.transmission.sent',
  payload: transmissionPayload,
});

/** Échec de transport définitif (après les reprises) ; `errorCode` technique. */
export const submissionTransmissionFailed = defineEvent({
  ...v1,
  name: 'submission.transmission.failed',
  payload: transmissionPayload,
});

/** Transmission annulée (raison dans la piste d'audit). */
export const submissionTransmissionCancelled = defineEvent({
  ...v1,
  name: 'submission.transmission.cancelled',
  payload: transmissionPayload,
});

/** Transmission de repli lancée sur un autre canal (panne, `M6_FALLBACK_SWITCH`). */
export const submissionTransmissionFallbackStarted = defineEvent({
  ...v1,
  name: 'submission.transmission.fallback_started',
  payload: transmissionPayload,
});

// ───────────────────────────── Accusés ─────────────────────────────

/** Accusé reçu (MDN, accusé FDA, *ACK Receipt*, rapport, réponse automatique…). */
export const submissionAckReceived = defineEvent({
  ...v1,
  name: 'submission.ack.received',
  payload: z
    .object({
      ackId: uuidSchema,
      type: m6AckTypeSchema,
      transmissionId: uuidSchema.optional(),
      messageId: z.string().min(1).max(500).optional(),
      coreId: z.string().min(1).max(200).optional(),
      officialTimestamp: isoInstantSchema.optional(),
    })
    .strict(),
});

/**
 * Réception officielle confirmée (INT-03). `hcOfficialReceiptAt` = horodatage de l'*ACK
 * Receipt* de Santé Canada (CESG), de l'ACK (E2B), ou, pour un canal sans accusé, horodatage
 * prouvé de l'envoi. `deemedReceiptDate` = jour ouvrable réputé (REQ-M6-009, calendriers
 * `CA_FED` + `ON`). Le module propriétaire de `deadlineId` marque son échéance `met` avec
 * `metAt` = la plus tardive de `hcOfficialReceiptAt` et du début de `deemedReceiptDate` (CESG).
 */
export const submissionReceiptConfirmed = defineEvent({
  ...v1,
  name: 'submission.receipt.confirmed',
  payload: z
    .object({
      submissionId: uuidSchema,
      transmissionId: uuidSchema,
      sourceModule: m6SubmissionSourceModuleSchema,
      sourceRef,
      deadlineId: uuidSchema.optional(),
      hcOfficialReceiptAt: isoInstantSchema,
      deemedReceiptDate: isoDateSchema,
      channel: submissionChannelSchema,
    })
    .strict(),
});

/** Rapport d'échec de validation de Santé Canada rapproché (REQ-M6-014). */
export const submissionHcValidationRejected = defineEvent({
  ...v1,
  name: 'submission.hc.validation_rejected',
  payload: z
    .object({
      submissionId: uuidSchema,
      transmissionId: uuidSchema,
      reportAckId: uuidSchema,
    })
    .strict(),
});

/**
 * ACK E2B reçu de Canada Vigilance (consommé par M1, qui émet `icsr.message.acknowledged` ou
 * `icsr.message.rejected`). Aucun contenu E2B dans la charge utile.
 */
export const submissionE2bAckReceived = defineEvent({
  ...v1,
  name: 'submission.e2b.ack_received',
  payload: z
    .object({
      submissionId: uuidSchema,
      icsrMessageId: uuidSchema,
      ackCode: m6E2bAckCodeSchema,
      ackFileId: uuidSchema,
      /** Accusé de M6 (`GET /api/v1/m6/acks/{ackId}/content`, décision 2026-11-29b). */
      ackId: uuidSchema.optional(),
      hcOfficialReceiptAt: isoInstantSchema.optional(),
    })
    .strict(),
});

// ───────────────────────────── Canaux ─────────────────────────────

const channelPayload = z
  .object({
    channel: submissionChannelSchema,
    authority: submissionAuthoritySchema.optional(),
    outageId: uuidSchema.optional(),
    mode: m6DeliveryModeSchema.optional(),
  })
  .strict();

/** Panne de canal déclarée (consommé par M7 : continuité). */
export const submissionChannelOutageDeclared = defineEvent({
  ...v1,
  name: 'submission.channel.outage_declared',
  payload: channelPayload,
});

/** Panne de canal close. */
export const submissionChannelOutageClosed = defineEvent({
  ...v1,
  name: 'submission.channel.outage_closed',
  payload: channelPayload,
});

/** Mode d'un canal modifié (`package` ↔ `direct`, barrière §11.1). */
export const submissionChannelModeChanged = defineEvent({
  ...v1,
  name: 'submission.channel.mode_changed',
  payload: channelPayload,
});

// ───────────────────────────── Certificats et démarches ─────────────────────────────

/** Certificat enregistré (empreinte seulement dans l'audit). */
export const submissionCertificateRegistered = defineEvent({
  ...v1,
  name: 'submission.certificate.registered',
  payload: z
    .object({
      certificateId: uuidSchema,
      purpose: m6CertificatePurposeSchema,
      environment: m6EnvironmentSchema,
    })
    .strict(),
});

/** Certificat proche de l'expiration (`M6_CERT_EXPIRY`). */
export const submissionCertificateExpiring = defineEvent({
  ...v1,
  name: 'submission.certificate.expiring',
  payload: z
    .object({
      certificateId: uuidSchema,
      notAfter: isoInstantSchema,
      daysLeft: z.number().int(),
    })
    .strict(),
});

/** État d'une démarche externe modifié (§11.1). */
export const submissionEnrollmentStatusChanged = defineEvent({
  ...v1,
  name: 'submission.enrollment.status_changed',
  payload: z
    .object({
      kind: m6EnrollmentKindSchema,
      environment: m6EnvironmentSchema.optional(),
      status: m6EnrollmentStatusSchema,
    })
    .strict(),
});

// ───────────────────────────── Profil, dossiers, rapprochement ─────────────────────────────

/** Profil de l'entreprise modifié. */
export const submissionCompanyProfileUpdated = defineEvent({
  ...v1,
  name: 'submission.company_profile.updated',
  payload: z.object({ companyProfileId: uuidSchema }).strict(),
});

/** Contact réglementaire créé, modifié ou supprimé (logiquement) ; aucune coordonnée. */
export const submissionContactChanged = defineEvent({
  ...v1,
  name: 'submission.contact.changed',
  payload: z
    .object({
      contactId: uuidSchema,
      companyProfileId: uuidSchema,
      change: z.enum(['created', 'updated', 'deleted']),
    })
    .strict(),
});

/** Dossier créé. */
export const submissionDossierCreated = defineEvent({
  ...v1,
  name: 'submission.dossier.created',
  payload: z
    .object({
      dossierId: uuidSchema,
      format: m6DossierFormatSchema,
      productId: uuidSchema.optional(),
    })
    .strict(),
});

/** Demande de numéro de dossier créée (REQ-M6-016). */
export const submissionDossierIdRequested = defineEvent({
  ...v1,
  name: 'submission.dossier_id.requested',
  payload: z
    .object({
      dossierIdRequestId: uuidSchema,
      productId: uuidSchema.optional(),
      plannedFilingDate: isoDateSchema,
      taskId: uuidSchema,
    })
    .strict(),
});

/** Revue du rapprochement signée. */
export const submissionReconciliationReviewed = defineEvent({
  ...v1,
  name: 'submission.reconciliation.reviewed',
  payload: z
    .object({
      reconciliationId: uuidSchema,
      anomalyCount: count,
      signatureId: uuidSchema,
    })
    .strict(),
});

/** Les 25 événements `submission.*` (registre 04 §3.3). */
export const SUBMISSION_EVENTS = [
  submissionRequestReceived,
  submissionPackageAssembled,
  submissionPackageValidated,
  submissionPackageValidationFailed,
  submissionPackageSigned,
  submissionTransmissionQueued,
  submissionTransmissionSent,
  submissionTransmissionFailed,
  submissionTransmissionCancelled,
  submissionTransmissionFallbackStarted,
  submissionAckReceived,
  submissionReceiptConfirmed,
  submissionHcValidationRejected,
  submissionE2bAckReceived,
  submissionChannelOutageDeclared,
  submissionChannelOutageClosed,
  submissionChannelModeChanged,
  submissionCertificateRegistered,
  submissionCertificateExpiring,
  submissionEnrollmentStatusChanged,
  submissionCompanyProfileUpdated,
  submissionContactChanged,
  submissionDossierCreated,
  submissionDossierIdRequested,
  submissionReconciliationReviewed,
] as const;

/** Nom d'un événement `submission.*`. */
export type SubmissionEventName = (typeof SUBMISSION_EVENTS)[number]['name'];
