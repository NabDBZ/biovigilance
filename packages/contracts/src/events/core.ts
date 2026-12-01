/**
 * Événements publiés par M0 (préfixe `core`, M0 §8.1 et `04_registres_transverses.md` §3.3),
 * `schemaVersion` 1, charges utiles strictes et sans PII.
 *
 * Les champs `reason` (désactivation, invalidation de signature) sont des motifs codés ou brefs,
 * **jamais** une donnée de patient : le texte complet reste dans la piste d'audit.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  moduleCodeSchema,
  semverSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { roleCodeSchema } from '../authz.js';
import {
  dinSchema,
  dinStatusSchema,
  documentTypeSchema,
  documentVersionStatusSchema,
  importItemStatusSchema,
  regulatoryRoleSchema,
  signatureTargetKindSchema,
} from '../enums.js';
import { signatureMeaningSchema } from '../esign.js';
import { configChangeTargetKindSchema } from '../settings.js';
import { referentialKindSchema } from '../referentials.js';
import { RULE_CODE_PATTERN } from '../deadlines.js';
import { defineEvent } from './define.js';

const seq = z.string().regex(/^\d+$/);
const code = z.string().regex(/^[a-z0-9][a-z0-9_.-]*$/);
const shortReason = z.string().min(1).max(500);
const ruleCode = z.string().regex(RULE_CODE_PATTERN);

const v1 = { schemaVersion: 1, owner: 'm0' } as const;

// ───────────────────────────── Audit ─────────────────────────────

const auditChainPayload = z
  .object({ fromSeq: seq, toSeq: seq, firstBrokenSeq: seq.optional() })
  .strict();

/** Chaîne d'audit vérifiée sans rupture (REQ-M0-020). */
export const coreAuditChainVerified = defineEvent({
  ...v1,
  name: 'core.audit.chain_verified',
  payload: auditChainPayload,
});

/** Rupture de la chaîne d'audit détectée : incident critique (REQ-M0-051). */
export const coreAuditChainVerificationFailed = defineEvent({
  ...v1,
  name: 'core.audit.chain_verification_failed',
  payload: auditChainPayload,
});

// ───────────────────────────── Configuration et contrats ─────────────────────────────

/** Changement de configuration appliqué (maîtrise des changements). */
export const coreConfigChanged = defineEvent({
  ...v1,
  name: 'core.config.changed',
  payload: z
    .object({
      changeRequestId: uuidSchema,
      targetKind: configChangeTargetKindSchema,
      targetKey: z.string().min(1).max(300),
    })
    .strict(),
});

/** Nouvelle version de `@biovigil/contracts` publiée. */
export const coreContractsReleased = defineEvent({
  ...v1,
  name: 'core.contracts.released',
  payload: z
    .object({ version: semverSchema, changelogUrl: z.string().url(), breaking: z.boolean() })
    .strict(),
});

// ───────────────────────────── Échéances ─────────────────────────────

const deadlineOutcomePayload = z
  .object({
    deadlineId: uuidSchema,
    rule: ruleCode,
    entity: entityRefSchema,
    dueAt: isoInstantSchema,
    metAt: isoInstantSchema.optional(),
    lateByMinutes: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Échéance planifiée. */
export const coreDeadlineScheduled = defineEvent({
  ...v1,
  name: 'core.deadline.scheduled',
  payload: z
    .object({
      deadlineId: uuidSchema,
      rule: ruleCode,
      entity: entityRefSchema,
      dueAt: isoInstantSchema,
    })
    .strict(),
});

/** Rappel d'échéance envoyé (idempotent par `offsetLabel`). */
export const coreDeadlineReminderSent = defineEvent({
  ...v1,
  name: 'core.deadline.reminder_sent',
  payload: z.object({ deadlineId: uuidSchema, offsetLabel: z.string().min(1).max(20) }).strict(),
});

/** Échéance escaladée (niveau 1, 2 ou 3). */
export const coreDeadlineEscalated = defineEvent({
  ...v1,
  name: 'core.deadline.escalated',
  payload: z.object({ deadlineId: uuidSchema, level: z.number().int().positive() }).strict(),
});

/** Échéance respectée (marquée par le module propriétaire, INT-03). */
export const coreDeadlineMet = defineEvent({
  ...v1,
  name: 'core.deadline.met',
  payload: deadlineOutcomePayload,
});

/** Échéance manquée. */
export const coreDeadlineMissed = defineEvent({
  ...v1,
  name: 'core.deadline.missed',
  payload: deadlineOutcomePayload,
});

/** Dérogation à une échéance (justification signée). */
export const coreDeadlineWaived = defineEvent({
  ...v1,
  name: 'core.deadline.waived',
  payload: deadlineOutcomePayload,
});

/** Échéance remplacée par un recommencement (REQ-M0-064). */
export const coreDeadlineSuperseded = defineEvent({
  ...v1,
  name: 'core.deadline.superseded',
  payload: deadlineOutcomePayload,
});

// ───────────────────────────── Documents et signatures ─────────────────────────────

/** Document créé. */
export const coreDocumentCreated = defineEvent({
  ...v1,
  name: 'core.document.created',
  payload: z
    .object({
      documentId: uuidSchema,
      number: z.string().min(1).max(100),
      type: documentTypeSchema,
      module: moduleCodeSchema,
      links: z.array(entityRefSchema),
    })
    .strict(),
});

/** Document rattaché à une entité. */
export const coreDocumentLinked = defineEvent({
  ...v1,
  name: 'core.document.linked',
  payload: z
    .object({
      documentId: uuidSchema,
      entity: entityRefSchema,
      role: z.enum(['subject', 'evidence', 'reference']),
    })
    .strict(),
});

/** Gel juridique placé ou levé. */
export const coreDocumentLegalHoldChanged = defineEvent({
  ...v1,
  name: 'core.document.legal_hold_changed',
  payload: z
    .object({ holdId: uuidSchema, documentIds: z.array(uuidSchema), placed: z.boolean() })
    .strict(),
});

/** Nouvelle version de document. */
export const coreDocumentVersionCreated = defineEvent({
  ...v1,
  name: 'core.document_version.created',
  payload: z
    .object({
      documentId: uuidSchema,
      versionId: uuidSchema,
      version: z.string().regex(/^\d+\.\d+$/),
    })
    .strict(),
});

/** Changement de statut d'une version (ex. `signed` : prête pour la soumission ; SOP : formation). */
export const coreDocumentVersionStatusChanged = defineEvent({
  ...v1,
  name: 'core.document_version.status_changed',
  payload: z
    .object({
      documentId: uuidSchema,
      versionId: uuidSchema,
      documentType: documentTypeSchema,
      module: moduleCodeSchema,
      from: documentVersionStatusSchema,
      to: documentVersionStatusSchema,
      hashSha256: sha256HexSchema.optional(),
    })
    .strict(),
});

/** Signature apposée. */
export const coreSignatureApplied = defineEvent({
  ...v1,
  name: 'core.signature.applied',
  payload: z
    .object({
      signatureId: uuidSchema,
      target: z.object({ kind: signatureTargetKindSchema, id: uuidSchema }).strict(),
      meaning: signatureMeaningSchema,
      signerUserId: uuidSchema,
      signedAt: isoInstantSchema,
      signedHash: sha256HexSchema,
    })
    .strict(),
});

/** Signatures d'une version invalidées (rejet ou modification en revue). */
export const coreSignatureInvalidated = defineEvent({
  ...v1,
  name: 'core.signature.invalidated',
  payload: z
    .object({
      documentVersionId: uuidSchema,
      count: z.number().int().nonnegative(),
      reason: shortReason,
    })
    .strict(),
});

/** Export généré (DOCX, PDF/A, ZIP, audit, rapport d'accès). */
export const coreExportGenerated = defineEvent({
  ...v1,
  name: 'core.export.generated',
  payload: z
    .object({
      exportId: uuidSchema,
      kind: z.enum(['docx', 'pdfa', 'zip', 'audit', 'access_report']),
      fileSha256: sha256HexSchema,
      destinationOrganizationId: uuidSchema.optional(),
    })
    .strict(),
});

// ───────────────────────────── Import et conservation ─────────────────────────────

/** Item d'import confirmé (document créé). */
export const coreImportItemConfirmed = defineEvent({
  ...v1,
  name: 'core.import.item_confirmed',
  payload: z
    .object({ itemId: uuidSchema, documentId: uuidSchema, links: z.array(entityRefSchema) })
    .strict(),
});

/** Lot d'import terminé (procès-verbal de transfert). */
export const coreImportBatchCompleted = defineEvent({
  ...v1,
  name: 'core.import.batch_completed',
  payload: z
    .object({
      batchId: uuidSchema,
      counts: z.partialRecord(importItemStatusSchema, z.number().int().nonnegative()),
      transferRecordDocumentId: uuidSchema,
    })
    .strict(),
});

/** Destruction exécutée (certificat). */
export const coreRetentionDisposalExecuted = defineEvent({
  ...v1,
  name: 'core.retention.disposal_executed',
  payload: z
    .object({
      disposalId: uuidSchema,
      documentIds: z.array(uuidSchema),
      certificateDocumentId: uuidSchema,
    })
    .strict(),
});

// ───────────────────────────── Inspection ─────────────────────────────

const inspectionPayload = z
  .object({ sessionId: uuidSchema, authority: z.string().min(1).max(200) })
  .strict();

/** Session d'inspection ouverte. */
export const coreInspectionOpened = defineEvent({
  ...v1,
  name: 'core.inspection.opened',
  payload: inspectionPayload,
});

/** Session d'inspection close. */
export const coreInspectionClosed = defineEvent({
  ...v1,
  name: 'core.inspection.closed',
  payload: inspectionPayload,
});

// ───────────────────────────── Référentiels ─────────────────────────────

/** Désignation réglementaire d'une personne ajoutée ou terminée (avis RSD de M4/M5). */
export const corePersonRegulatoryRoleChanged = defineEvent({
  ...v1,
  name: 'core.person.regulatory_role_changed',
  payload: z
    .object({
      personId: uuidSchema,
      role: regulatoryRoleSchema,
      change: z.enum(['designated', 'ended']),
      effectiveDate: isoDateSchema,
    })
    .strict(),
});

/** Statut d'un DIN modifié (à la demande de M5 ou M4). */
export const corePresentationDinStatusChanged = defineEvent({
  ...v1,
  name: 'core.presentation.din_status_changed',
  payload: z
    .object({
      presentationId: uuidSchema,
      /** Absent tant qu'aucun DIN n'est attribué (`pending`). */
      din: dinSchema.nullable(),
      from: dinStatusSchema,
      to: dinStatusSchema,
    })
    .strict(),
});

/** Élément de référentiel modifié (chemins modifiés seulement, sans valeurs). */
export const coreReferentialUpdated = defineEvent({
  ...v1,
  name: 'core.referential.updated',
  payload: z
    .object({
      kind: referentialKindSchema,
      id: uuidSchema,
      changedPaths: z.array(z.string().min(1).max(200)),
    })
    .strict(),
});

// ───────────────────────────── Sécurité et système ─────────────────────────────

/** Signal d'incident de confidentialité présumé (registre Loi 25, M7). */
export const coreSecurityPrivacyIncidentSuspected = defineEvent({
  ...v1,
  name: 'core.security.privacy_incident_suspected',
  payload: z
    .object({
      signal: z.enum(['mass_unmask', 'mass_export', 'failed_logins', 'off_hours_access']),
      userId: uuidSchema.optional(),
      count: z.number().int().nonnegative(),
      windowMinutes: z.number().int().positive(),
    })
    .strict(),
});

/** Incident système détecté (composant et sévérité sous forme de codes). */
export const coreSystemIncidentDetected = defineEvent({
  ...v1,
  name: 'core.system.incident_detected',
  payload: z
    .object({ component: code, severity: code, correlationId: z.string().min(1).max(200) })
    .strict(),
});

// ───────────────────────────── Tâches ─────────────────────────────

const taskPayload = z
  .object({
    taskId: uuidSchema,
    type: z.string().regex(/^(core|m[1-8])\.[a-z0-9_.]+$/),
    entity: entityRefSchema,
    assigneeUserId: uuidSchema.optional(),
    assigneeRole: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .optional(),
  })
  .strict();

/** Tâche assignée (ou prise). */
export const coreTaskAssigned = defineEvent({
  ...v1,
  name: 'core.task.assigned',
  payload: taskPayload,
});

/** Tâche terminée. */
export const coreTaskCompleted = defineEvent({
  ...v1,
  name: 'core.task.completed',
  payload: taskPayload,
});

// ───────────────────────────── Utilisateurs et rôles ─────────────────────────────

/** Compte provisionné (premier login ou compte de service). */
export const coreUserProvisioned = defineEvent({
  ...v1,
  name: 'core.user.provisioned',
  payload: z.object({ userId: uuidSchema, isServiceAccount: z.boolean() }).strict(),
});

/** Connexion réussie. */
export const coreUserLoggedIn = defineEvent({
  ...v1,
  name: 'core.user.logged_in',
  payload: z
    .object({ userId: uuidSchema, sessionId: z.string().min(1).max(200), mfa: z.boolean() })
    .strict(),
});

/** Compte désactivé (motif codé ou bref, sans PII). */
export const coreUserDeactivated = defineEvent({
  ...v1,
  name: 'core.user.deactivated',
  payload: z.object({ userId: uuidSchema, reason: shortReason }).strict(),
});

/** Déclaration de signature électronique acceptée. */
export const coreUserEsignDeclarationAccepted = defineEvent({
  ...v1,
  name: 'core.user.esign_declaration_accepted',
  payload: z.object({ userId: uuidSchema, declarationVersion: z.string().min(1).max(50) }).strict(),
});

const roleAssignmentPayload = z
  .object({
    assignmentId: uuidSchema,
    userId: uuidSchema,
    roleCode: roleCodeSchema,
    scope: z
      .object({ module: moduleCodeSchema.optional(), productId: uuidSchema.optional() })
      .strict()
      .optional(),
    approvedBy: uuidSchema.optional(),
  })
  .strict();

/** Rôle demandé (en attente si privilégié). */
export const coreUserRoleRequested = defineEvent({
  ...v1,
  name: 'core.user.role_requested',
  payload: roleAssignmentPayload,
});

/** Rôle accordé. */
export const coreUserRoleGranted = defineEvent({
  ...v1,
  name: 'core.user.role_granted',
  payload: roleAssignmentPayload,
});

/** Rôle révoqué. */
export const coreUserRoleRevoked = defineEvent({
  ...v1,
  name: 'core.user.role_revoked',
  payload: roleAssignmentPayload,
});

/** Tous les événements publiés par M0 (à déclarer dans `manifest.events` de M0). */
export const CORE_EVENTS = [
  coreAuditChainVerified,
  coreAuditChainVerificationFailed,
  coreConfigChanged,
  coreContractsReleased,
  coreDeadlineScheduled,
  coreDeadlineReminderSent,
  coreDeadlineEscalated,
  coreDeadlineMet,
  coreDeadlineMissed,
  coreDeadlineWaived,
  coreDeadlineSuperseded,
  coreDocumentCreated,
  coreDocumentLinked,
  coreDocumentLegalHoldChanged,
  coreDocumentVersionCreated,
  coreDocumentVersionStatusChanged,
  coreSignatureApplied,
  coreSignatureInvalidated,
  coreExportGenerated,
  coreImportItemConfirmed,
  coreImportBatchCompleted,
  coreRetentionDisposalExecuted,
  coreInspectionOpened,
  coreInspectionClosed,
  corePersonRegulatoryRoleChanged,
  corePresentationDinStatusChanged,
  coreReferentialUpdated,
  coreSecurityPrivacyIncidentSuspected,
  coreSystemIncidentDetected,
  coreTaskAssigned,
  coreTaskCompleted,
  coreUserProvisioned,
  coreUserLoggedIn,
  coreUserDeactivated,
  coreUserEsignDeclarationAccepted,
  coreUserRoleRequested,
  coreUserRoleGranted,
  coreUserRoleRevoked,
] as const;

/** Nom d'un événement `core.*`. */
export type CoreEventName = (typeof CORE_EVENTS)[number]['name'];
