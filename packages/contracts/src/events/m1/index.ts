/**
 * Événements publiés par M1 (préfixe `icsr`, `M1_cas_individuels.md` §8 et
 * `04_registres_transverses.md` §3.3), `schemaVersion` 1, charges utiles strictes et **sans
 * PII** : identifiants, codes (MedDRA, règles, motifs), dates et booléens. Le consommateur lit
 * le détail par l'API de M1, avec ses permissions.
 *
 * `icsr.config.flag_changed` n'est pas déclaré : il est remplacé par `core.config.changed` (M0),
 * les flags de M1 étant gérés par M0 (INT-15).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  sha256HexSchema,
  uuidSchema,
} from '../../common.js';
import { rsdScheduleSchema } from '../../enums.js';
import { RULE_CODE_PATTERN } from '../../deadlines.js';
import { defineEvent } from '../define.js';
import {
  ackBatchCodeSchema,
  ackMessageCodeSchema,
  caseSectionSchema,
  caseStatusSchema,
  destinationSchema,
  e2bFormatSchema,
  exchangeDirectionSchema,
  followUpStatusSchema,
  intakeChannelSchema,
  qualityIssueSituationSchema,
  specialSituationSchema,
} from '../../m1/enums.js';
import {
  batchLotSchema,
  caseNumberSchema,
  meddraCodeSchema,
  meddraVersionSchema,
  messageProfileSchema,
  shortCodeSchema,
  versionNoSchema,
} from '../../m1/pii.js';

const v1 = { schemaVersion: 1, owner: 'm1' } as const;
const m1RuleCode = z
  .string()
  .regex(RULE_CODE_PATTERN)
  .refine((c) => c.startsWith('M1_'), 'règle M1 attendue');
const count = z.number().int().nonnegative();

// ───────────────────────────── Réception ─────────────────────────────

/** Signalement reçu (tout canal). */
export const icsrIntakeReceived = defineEvent({
  ...v1,
  name: 'icsr.intake.received',
  payload: z
    .object({
      intakeId: uuidSchema,
      channel: intakeChannelSchema,
      receivedAt: isoInstantSchema,
      awarenessPartyOrgId: uuidSchema,
    })
    .strict(),
});

/** Réception valide : 4 critères remplis, jour 0 calculé (REQ-M1-005, REQ-M1-006). */
export const icsrIntakeValidated = defineEvent({
  ...v1,
  name: 'icsr.intake.validated',
  payload: z.object({ intakeId: uuidSchema, day0At: isoInstantSchema }).strict(),
});

/** Réception exclue (hors produit Biomed, REQ-M1-011). */
export const icsrIntakeExcluded = defineEvent({
  ...v1,
  name: 'icsr.intake.excluded',
  payload: z.object({ intakeId: uuidSchema, exclusionCriterion: shortCodeSchema }).strict(),
});

// ───────────────────────────── Cas ─────────────────────────────

/** Cas créé ; `sourceRef` = issue M3 (littérature) ou plainte M4 (INT-06). */
export const icsrCaseCreated = defineEvent({
  ...v1,
  name: 'icsr.case.created',
  payload: z
    .object({
      caseId: uuidSchema,
      caseNumber: caseNumberSchema,
      productIds: z.array(uuidSchema),
      day0At: isoInstantSchema,
      isControlledSubstance: z.boolean(),
      sourceRef: entityRefSchema.optional(),
    })
    .strict(),
});

const caseChangePayload = z
  .object({
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    from: caseStatusSchema.optional(),
    to: caseStatusSchema.optional(),
    changedSections: z.array(caseSectionSchema).optional(),
  })
  .strict();

/** Version brouillon modifiée (sections C à H). */
export const icsrCaseUpdated = defineEvent({
  ...v1,
  name: 'icsr.case.updated',
  payload: caseChangePayload,
});

/** Nouvelle version (`followup` ou `amendment`) clonée. */
export const icsrCaseVersionCreated = defineEvent({
  ...v1,
  name: 'icsr.case.version_created',
  payload: caseChangePayload,
});

/** Transition d'état du cas (§3.3). */
export const icsrCaseStatusChanged = defineEvent({
  ...v1,
  name: 'icsr.case.status_changed',
  payload: caseChangePayload,
});

/** Triage confirmé : gravité, caractère prévu, pays et règles applicables. */
export const icsrCaseTriaged = defineEvent({
  ...v1,
  name: 'icsr.case.triaged',
  payload: z
    .object({
      caseId: uuidSchema,
      versionNo: versionNoSchema,
      isSerious: z.boolean(),
      isUnexpected: z.boolean(),
      isDomestic: z.boolean(),
      ruleCodes: z.array(m1RuleCode),
    })
    .strict(),
});

/** Suivi reçu ; `day0At` présent si le renseignement est nouveau et important (REQ-M1-014). */
export const icsrCaseFollowupReceived = defineEvent({
  ...v1,
  name: 'icsr.case.followup_received',
  payload: z
    .object({
      caseId: uuidSchema,
      versionNo: versionNoSchema,
      significantNewInfo: z.boolean(),
      day0At: isoInstantSchema.optional(),
    })
    .strict(),
});

/** Version approuvée et verrouillée (instantané haché). */
export const icsrCaseVersionLocked = defineEvent({
  ...v1,
  name: 'icsr.case.version_locked',
  payload: z
    .object({
      caseId: uuidSchema,
      versionNo: versionNoSchema,
      snapshotSha256: sha256HexSchema,
      meddraVersion: meddraVersionSchema,
      productIds: z.array(uuidSchema),
      ptCodes: z.array(meddraCodeSchema),
    })
    .strict(),
});

/**
 * Situation spéciale signalée (vol, perte, détournement, contrefaçon d'une substance désignée…) :
 * M4 ouvre l'incident RSD (INT-05). `caseId` absent pour une information `non_case_information`.
 */
export const icsrCaseSpecialSituationFlagged = defineEvent({
  ...v1,
  name: 'icsr.case.special_situation_flagged',
  payload: z
    .object({
      caseId: uuidSchema.optional(),
      intakeId: uuidSchema,
      intakeReceivedAt: isoInstantSchema,
      awarenessPartyOrgId: uuidSchema,
      situations: z.array(specialSituationSchema).min(1),
      substanceIds: z.array(uuidSchema),
      rsdSchedules: z.array(rsdScheduleSchema),
      batchLots: z.array(batchLotSchema),
    })
    .strict(),
});

/** Problème de qualité signalé à M4 (plainte qualité). */
export const icsrCaseQualityIssueFlagged = defineEvent({
  ...v1,
  name: 'icsr.case.quality_issue_flagged',
  payload: z
    .object({
      caseId: uuidSchema,
      productPresentationId: uuidSchema,
      batchLot: batchLotSchema,
      situation: qualityIssueSituationSchema,
    })
    .strict(),
});

/** Cas soumis (M6 a confirmé l'envoi). */
export const icsrCaseSubmitted = defineEvent({
  ...v1,
  name: 'icsr.case.submitted',
  payload: z
    .object({
      caseId: uuidSchema,
      versionNo: versionNoSchema,
      messageId: uuidSchema,
      submissionId: uuidSchema,
      sentAt: isoInstantSchema,
      ruleCode: m1RuleCode,
      dueAt: isoInstantSchema,
    })
    .strict(),
});

const nullificationPayload = z
  .object({ caseId: uuidSchema, masterCaseId: uuidSchema.optional(), reasonCode: shortCodeSchema })
  .strict();

/** Annulation demandée (version `nullification` signée, REQ-M1-016, REQ-M1-040). */
export const icsrCaseNullificationRequested = defineEvent({
  ...v1,
  name: 'icsr.case.nullification_requested',
  payload: nullificationPayload,
});

/** Cas annulé (ACK de l'annulation reçu). */
export const icsrCaseNullified = defineEvent({
  ...v1,
  name: 'icsr.case.nullified',
  payload: nullificationPayload,
});

/** Doublon confirmé (fusion dans le cas principal). */
export const icsrCaseDuplicateConfirmed = defineEvent({
  ...v1,
  name: 'icsr.case.duplicate_confirmed',
  payload: z.object({ masterCaseId: uuidSchema, duplicateCaseId: uuidSchema }).strict(),
});

// ───────────────────────────── Suivis ─────────────────────────────

const followUpPayload = z
  .object({
    caseId: uuidSchema,
    attemptNo: z.number().int().positive(),
    status: followUpStatusSchema,
  })
  .strict();

/** Demande de suivi faite au déclarant. */
export const icsrFollowupRequested = defineEvent({
  ...v1,
  name: 'icsr.followup.requested',
  payload: followUpPayload,
});

/** Demande de suivi close (réponse, sans réponse ou arrêt justifié). */
export const icsrFollowupClosed = defineEvent({
  ...v1,
  name: 'icsr.followup.closed',
  payload: followUpPayload,
});

// ───────────────────────────── Messages E2B ─────────────────────────────

const messageResultPayload = z
  .object({
    messageId: uuidSchema,
    caseId: uuidSchema,
    format: e2bFormatSchema,
    profile: messageProfileSchema,
    errorCount: count,
  })
  .strict();

/** Message E2B généré. */
export const icsrMessageGenerated = defineEvent({
  ...v1,
  name: 'icsr.message.generated',
  payload: messageResultPayload,
});

/** Message valide (XSD, règles ICH et Santé Canada). */
export const icsrMessageValidated = defineEvent({
  ...v1,
  name: 'icsr.message.validated',
  payload: messageResultPayload,
});

/** Message invalide. */
export const icsrMessageValidationFailed = defineEvent({
  ...v1,
  name: 'icsr.message.validation_failed',
  payload: messageResultPayload,
});

/**
 * Soumission demandée (traçabilité) : la `Submission` est créée par l'appel synchrone
 * `POST /api/v1/m6/submissions` (INT-02), pas par cet événement.
 */
export const icsrMessageSubmissionRequested = defineEvent({
  ...v1,
  name: 'icsr.message.submission_requested',
  payload: z
    .object({
      messageId: uuidSchema,
      caseId: uuidSchema,
      destination: destinationSchema,
      attachmentId: uuidSchema,
      sha256: sha256HexSchema,
      submissionId: uuidSchema,
    })
    .strict(),
});

/** ACK AA/CA rapproché (échéance marquée `met` par M1, INT-03). */
export const icsrMessageAcknowledged = defineEvent({
  ...v1,
  name: 'icsr.message.acknowledged',
  payload: z
    .object({
      messageId: uuidSchema,
      batchCode: ackBatchCodeSchema,
      messageCode: ackMessageCodeSchema,
      /** Numéro local attribué par Santé Canada (ex. AER), s'il est fourni. */
      receiverLocalNo: z.string().min(1).max(50).optional(),
    })
    .strict(),
});

/**
 * ACK AE/AR/CR : message rejeté. `messageCode` est absent quand le lot entier est rejeté (AR
 * sans section ACK.B).
 */
export const icsrMessageRejected = defineEvent({
  ...v1,
  name: 'icsr.message.rejected',
  payload: z
    .object({
      messageId: uuidSchema,
      batchCode: ackBatchCodeSchema,
      messageCode: ackMessageCodeSchema.optional(),
      errorCount: count,
    })
    .strict(),
});

// ───────────────────────────── Partenaires, référentiels ─────────────────────────────

/** Échange avec un concédant effectué. */
export const icsrPartnerExchangeSent = defineEvent({
  ...v1,
  name: 'icsr.partner_exchange.sent',
  payload: z
    .object({
      caseId: uuidSchema,
      partnerId: uuidSchema,
      direction: exchangeDirectionSchema,
      dueAt: isoInstantSchema.optional(),
      exchangedAt: isoInstantSchema,
    })
    .strict(),
});

/** Réconciliation périodique avec un partenaire terminée. */
export const icsrReconciliationCompleted = defineEvent({
  ...v1,
  name: 'icsr.reconciliation.completed',
  payload: z
    .object({
      partnerId: uuidSchema,
      period: z.object({ from: isoDateSchema, to: isoDateSchema }).strict(),
      discrepancyCount: count,
    })
    .strict(),
});

/** Nouvelle version MedDRA activée (signée par `pv_head`, REQ-M1-020). */
export const icsrMeddraVersionActivated = defineEvent({
  ...v1,
  name: 'icsr.meddra_version.activated',
  payload: z
    .object({ version: meddraVersionSchema, previousVersion: meddraVersionSchema.optional() })
    .strict(),
});

/** RSI (monographie canadienne) activée pour un produit. */
export const icsrRsiActivated = defineEvent({
  ...v1,
  name: 'icsr.rsi.activated',
  payload: z
    .object({ productId: uuidSchema, rsiId: uuidSchema, effectiveFrom: isoInstantSchema })
    .strict(),
});

/** Tous les événements publiés par M1 (à déclarer dans `manifest.events` de M1). */
export const M1_EVENTS = [
  icsrIntakeReceived,
  icsrIntakeValidated,
  icsrIntakeExcluded,
  icsrCaseCreated,
  icsrCaseUpdated,
  icsrCaseVersionCreated,
  icsrCaseStatusChanged,
  icsrCaseTriaged,
  icsrCaseFollowupReceived,
  icsrCaseVersionLocked,
  icsrCaseSpecialSituationFlagged,
  icsrCaseQualityIssueFlagged,
  icsrCaseSubmitted,
  icsrCaseNullificationRequested,
  icsrCaseNullified,
  icsrCaseDuplicateConfirmed,
  icsrFollowupRequested,
  icsrFollowupClosed,
  icsrMessageGenerated,
  icsrMessageValidated,
  icsrMessageValidationFailed,
  icsrMessageSubmissionRequested,
  icsrMessageAcknowledged,
  icsrMessageRejected,
  icsrPartnerExchangeSent,
  icsrReconciliationCompleted,
  icsrMeddraVersionActivated,
  icsrRsiActivated,
] as const;

/** Nom d'un événement `icsr.*`. */
export type IcsrEventName = (typeof M1_EVENTS)[number]['name'];

/** Événements du registre 04 §3.3 au préfixe `icsr` que M1 ne déclare pas (remplacés). */
export const M1_REPLACED_EVENTS = ['icsr.config.flag_changed'] as const;
