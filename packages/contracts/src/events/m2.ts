/**
 * Événements publiés par M2 (préfixe `safety`, `M2_rapports_signaux.md` §8 et
 * `04_registres_transverses.md` §3.3), `schemaVersion` 1, charges utiles strictes et **sans
 * PII** (M2 ne stocke aucune PII, §5) : identifiants, codes, dates et booléens. Le consommateur
 * lit le détail par l'API de M2, avec ses permissions.
 *
 * Événements « voir l'API du module » : charge utile minimale (04 §3.2, règle 6) — identifiants
 * de l'entité, `occurredAt`, `actorId`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, sha256HexSchema, uuidSchema } from '../common.js';
import { defineEvent } from './define.js';
import {
  m2ActionTypeSchema,
  m2ApplicabilitySchema,
  m2CommitmentKindSchema,
  m2HcRequestTypeSchema,
  m2NoticeOriginSchema,
  m2PrioritySchema,
  m2SigChangeConclusionSchema,
  m2SignalConclusionSchema,
  m2SignalSourceSchema,
  m2WatchRunStatusSchema,
} from '../m2/enums.js';

const v1 = { schemaVersion: 1, owner: 'm2' } as const;
const minimal = { occurredAt: isoInstantSchema, actorId: uuidSchema.optional() };
const count = z.number().int().nonnegative();
/** Code d'autorité étrangère (ex. `FDA`, `EMA`). */
const authorityCode = z.string().regex(/^[A-Z][A-Z0-9_]{1,15}$/);
/** Base légale abrégée (ex. `C.01.019`, `LAD 21.32`) : code, jamais de texte libre. */
const legalBasisCode = z.string().trim().min(1).max(40);
/** Justification codée (clé de motif ou identifiant de document), sans texte libre. */
const rationaleRef = z
  .object({
    code: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .max(64),
    documentVersionId: uuidSchema.optional(),
  })
  .strict();
/** Référence de source d'un signal : `{module, entityType, entityId}`. */
const sourceRef = z
  .object({
    module: z.enum(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']),
    entityType: z.string().regex(/^[a-z][a-z0-9_]*$/),
    entityId: uuidSchema,
  })
  .strict();

// ───────────────────────────── Rapports (RSA, RSSP) ─────────────────────────────

/** Rapport planifié (une période créée par l'approbation d'un calendrier). */
export const safetyReportScheduled = defineEvent({
  ...v1,
  name: 'safety.report.scheduled',
  payload: z
    .object({
      reportId: uuidSchema,
      substanceId: uuidSchema,
      periodStart: isoDateSchema,
      periodEnd: isoDateSchema,
      dlp: isoDateSchema,
    })
    .strict(),
});

/** Données gelées à la DLP (consommateur : M3, synthèse de la littérature). */
export const safetyReportDataLocked = defineEvent({
  ...v1,
  name: 'safety.report.data_locked',
  payload: z
    .object({
      reportId: uuidSchema,
      substanceId: uuidSchema,
      periodStart: isoDateSchema,
      periodEnd: isoDateSchema,
      lockedAt: isoInstantSchema,
    })
    .strict(),
});

/** Instantané de compilation haché. */
export const safetyReportCompiled = defineEvent({
  ...v1,
  name: 'safety.report.compiled',
  payload: z
    .object({
      reportId: uuidSchema,
      snapshotId: uuidSchema,
      intervalCaseCount: count,
      sha256: sha256HexSchema,
    })
    .strict(),
});

/** Rapport passé à `final` (signatures `reviewed` et `approved`). */
export const safetyReportFinalized = defineEvent({
  ...v1,
  name: 'safety.report.finalized',
  payload: z
    .object({
      reportId: uuidSchema,
      documentVersionId: uuidSchema,
      sigChangeConclusion: m2SigChangeConclusionSchema,
    })
    .strict(),
});

/** Rapport final (événement d'API). */
export const safetyReportFinal = defineEvent({
  ...v1,
  name: 'safety.report.final',
  payload: z.object({ reportId: uuidSchema, ...minimal }).strict(),
});

/** Demande de soumission tracée (la `Submission` naît de `POST /api/v1/m6/submissions`, INT-02). */
export const safetyReportSubmissionRequested = defineEvent({
  ...v1,
  name: 'safety.report.submission_requested',
  payload: z
    .object({
      reportId: uuidSchema,
      hcRequestId: uuidSchema.optional(),
      documentVersionIds: z.array(uuidSchema).min(1),
      submissionId: uuidSchema,
    })
    .strict(),
});

/** Demande de Santé Canada enregistrée (compte à rebours). */
export const safetyHcRequestReceived = defineEvent({
  ...v1,
  name: 'safety.hc_request.received',
  payload: z
    .object({
      hcRequestId: uuidSchema,
      type: m2HcRequestTypeSchema,
      legalBasis: legalBasisCode,
      dueAt: isoInstantSchema,
      dueIsProvisional: z.boolean(),
    })
    .strict(),
});

/** Paquet d'inspection généré (événement d'API). */
export const safetyInspectionPackageGenerated = defineEvent({
  ...v1,
  name: 'safety.inspection_package.generated',
  payload: z.object({ jobId: uuidSchema, ...minimal }).strict(),
});

// ───────────────────────────── Signaux ─────────────────────────────

/** Signal détecté (création manuelle, revue de détection, littérature, plainte…). */
export const safetySignalDetected = defineEvent({
  ...v1,
  name: 'safety.signal.detected',
  payload: z
    .object({
      signalId: uuidSchema,
      substanceId: uuidSchema,
      sourceType: m2SignalSourceSchema,
      sourceRefs: z.array(sourceRef),
    })
    .strict(),
});

const signalValidation = z
  .object({ signalId: uuidSchema, priority: m2PrioritySchema.optional(), rationale: rationaleRef })
  .strict();

/** Signal validé par un PSQ (e-sign `reviewed`). */
export const safetySignalValidated = defineEvent({
  ...v1,
  name: 'safety.signal.validated',
  payload: signalValidation,
});

/** Signal non validé par un PSQ (e-sign `reviewed`). */
export const safetySignalNotValidated = defineEvent({
  ...v1,
  name: 'safety.signal.not_validated',
  payload: signalValidation,
});

/** Évaluation du signal signée (événement d'API). */
export const safetySignalAssessed = defineEvent({
  ...v1,
  name: 'safety.signal.assessed',
  payload: z.object({ signalId: uuidSchema, ...minimal }).strict(),
});

/** Décision du pv_head (e-sign `approved`) et actions créées. */
export const safetySignalDecided = defineEvent({
  ...v1,
  name: 'safety.signal.decided',
  payload: z
    .object({
      signalId: uuidSchema,
      conclusion: m2SignalConclusionSchema,
      actions: z
        .array(z.object({ type: m2ActionTypeSchema, dueAt: isoInstantSchema.optional() }).strict())
        .max(50),
    })
    .strict(),
});

const signalClosure = z
  .object({
    signalId: uuidSchema,
    conclusion: m2SignalConclusionSchema.optional(),
    reason: rationaleRef.optional(),
  })
  .strict();

/** Signal clos. */
export const safetySignalClosed = defineEvent({
  ...v1,
  name: 'safety.signal.closed',
  payload: signalClosure,
});

/** Signal rouvert (information nouvelle importante). */
export const safetySignalReopened = defineEvent({
  ...v1,
  name: 'safety.signal.reopened',
  payload: signalClosure,
});

/** Exécution d'une règle de détection terminée. */
export const safetyDetectionCompleted = defineEvent({
  ...v1,
  name: 'safety.detection.completed',
  payload: z
    .object({ runId: uuidSchema, ruleId: uuidSchema, substanceId: uuidSchema, candidates: count })
    .strict(),
});

// ───────────────────────────── Mesures étrangères ─────────────────────────────

/** Cycle de veille d'une autorité étrangère terminé (preuve, M7). */
export const safetyForeignWatchCompleted = defineEvent({
  ...v1,
  name: 'safety.foreign_watch.completed',
  payload: z
    .object({
      runId: uuidSchema,
      authorityCode,
      status: m2WatchRunStatusSchema,
      itemsMatched: count,
    })
    .strict(),
});

/** Mesure étrangère enregistrée : heure 0 des 72 h (alerte immédiate au pv_head). */
export const safetyForeignActionDetected = defineEvent({
  ...v1,
  name: 'safety.foreign_action.detected',
  payload: z
    .object({
      foreignActionId: uuidSchema,
      authorityCode,
      substanceId: uuidSchema,
      awarenessAt: isoInstantSchema,
      dueAt: isoInstantSchema,
    })
    .strict(),
});

/** Mesure étrangère triée (M4 si BPF ou qualité). */
export const safetyForeignActionTriaged = defineEvent({
  ...v1,
  name: 'safety.foreign_action.triaged',
  payload: z
    .object({
      foreignActionId: uuidSchema,
      applicability: m2ApplicabilitySchema,
      gmpOrQuality: z.boolean(),
    })
    .strict(),
});

/** Avis de mesure étrangère soumis à Santé Canada. */
export const safetyForeignActionNotified = defineEvent({
  ...v1,
  name: 'safety.foreign_action.notified',
  payload: z
    .object({
      foreignActionId: uuidSchema,
      submissionId: uuidSchema,
      submittedAt: isoInstantSchema,
      withinDeadline: z.boolean(),
    })
    .strict(),
});

/** Formulaire de suivi d'une mesure étrangère envoyé (événement d'API). */
export const safetyForeignActionFollowUpSent = defineEvent({
  ...v1,
  name: 'safety.foreign_action.follow_up_sent',
  payload: z.object({ foreignActionId: uuidSchema, submissionId: uuidSchema, ...minimal }).strict(),
});

// ───────────────────────────── Changement important ─────────────────────────────

/** Conclusion « changement important » (jour 0 de `M2_HC_SIG_CHANGE_NOTIFY`). */
export const safetySignificantChangeConcluded = defineEvent({
  ...v1,
  name: 'safety.significant_change.concluded',
  payload: z
    .object({
      noticeId: uuidSchema,
      substanceId: uuidSchema,
      origin: m2NoticeOriginSchema,
      conclusionAt: isoInstantSchema,
      dueAt: isoInstantSchema,
    })
    .strict(),
});

/** Avis de changement important soumis. */
export const safetySignificantChangeNotified = defineEvent({
  ...v1,
  name: 'safety.significant_change.notified',
  payload: z
    .object({ noticeId: uuidSchema, submissionId: uuidSchema, submittedAt: isoInstantSchema })
    .strict(),
});

// ───────────────────────────── PGR ─────────────────────────────

const rmpPayload = z
  .object({
    rmpId: uuidSchema,
    versionLabel: z.string().trim().min(1).max(32),
    submissionId: uuidSchema.optional(),
  })
  .strict();

/** PGR soumis à Santé Canada. */
export const safetyRmpSubmitted = defineEvent({
  ...v1,
  name: 'safety.rmp.submitted',
  payload: rmpPayload,
});

/** PGR accepté par Santé Canada. */
export const safetyRmpAccepted = defineEvent({
  ...v1,
  name: 'safety.rmp.accepted',
  payload: rmpPayload,
});

const commitmentPayload = z
  .object({
    commitmentId: uuidSchema,
    rmpId: uuidSchema,
    kind: m2CommitmentKindSchema,
    dueAt: isoDateSchema.optional(),
  })
  .strict();

/** Engagement de PGR terminé. */
export const safetyRmpCommitmentCompleted = defineEvent({
  ...v1,
  name: 'safety.rmp_commitment.completed',
  payload: commitmentPayload,
});

/** Engagement de PGR en retard. */
export const safetyRmpCommitmentOverdue = defineEvent({
  ...v1,
  name: 'safety.rmp_commitment.overdue',
  payload: commitmentPayload,
});

// ───────────────────────────── Communications sur les risques ─────────────────────────────

/** CRPS diffusée (jour 0 du rapport de distribution à 14 j). */
export const safetyRiskCommunicationDisseminated = defineEvent({
  ...v1,
  name: 'safety.risk_communication.disseminated',
  payload: z
    .object({
      riskCommId: uuidSchema,
      disseminatedAt: isoInstantSchema,
      distributionDueAt: isoInstantSchema,
    })
    .strict(),
});

/** Rapport de distribution envoyé (événement d'API). */
export const safetyRiskCommunicationDistributionReported = defineEvent({
  ...v1,
  name: 'safety.risk_communication.distribution_reported',
  payload: z.object({ riskCommId: uuidSchema, ...minimal }).strict(),
});

/** Tous les événements publiés par M2 (à déclarer dans `manifest.events` de M2). */
export const M2_EVENTS = [
  safetyReportScheduled,
  safetyReportDataLocked,
  safetyReportCompiled,
  safetyReportFinalized,
  safetyReportFinal,
  safetyReportSubmissionRequested,
  safetyHcRequestReceived,
  safetyInspectionPackageGenerated,
  safetySignalDetected,
  safetySignalValidated,
  safetySignalNotValidated,
  safetySignalAssessed,
  safetySignalDecided,
  safetySignalClosed,
  safetySignalReopened,
  safetyDetectionCompleted,
  safetyForeignWatchCompleted,
  safetyForeignActionDetected,
  safetyForeignActionTriaged,
  safetyForeignActionNotified,
  safetyForeignActionFollowUpSent,
  safetySignificantChangeConcluded,
  safetySignificantChangeNotified,
  safetyRmpSubmitted,
  safetyRmpAccepted,
  safetyRmpCommitmentCompleted,
  safetyRmpCommitmentOverdue,
  safetyRiskCommunicationDisseminated,
  safetyRiskCommunicationDistributionReported,
] as const;

/** Nom d'un événement `safety.*`. */
export type SafetyEventName = (typeof M2_EVENTS)[number]['name'];
