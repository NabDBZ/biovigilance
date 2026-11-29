/**
 * Événements `homologation.*` publiés par M5 (`M5_veille_homologations.md` §8 ; registre
 * `04_registres_transverses.md` §3.3), `schemaVersion` 1, charges utiles strictes et **sans
 * PII** (aucun contact de concédant, aucune condition financière).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import {
  m5AuthStatusSchema,
  m5AuthSubtypeSchema,
  m5DealStageSchema,
  m5LabellingTriggerSchema,
  m5ReferenceKindSchema,
  m5ScenarioSchema,
} from '../../m5/enums.js';

const v1 = { schemaVersion: 1, owner: 'm5' } as const;
const minimal = { occurredAt: isoInstantSchema, actorId: uuidSchema.optional() };
/** Code de référentiel (frais, norme, jalon), en majuscules (ex. `HC_ADMIN_45`, `B06`). */
const refCode = z
  .string()
  .regex(/^[A-Z0-9][A-Z0-9_.-]*$/)
  .max(64);
/** Période `AAAA-MM`. */
const period = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
/** Montant en millions de dollars canadiens (VAN), arrondi au centième. */
const musd = z.number().finite();

const authorizationScope = z
  .object({
    authorizationId: uuidSchema,
    subtype: m5AuthSubtypeSchema,
    productIds: z.array(uuidSchema),
    presentationIds: z.array(uuidSchema),
    scenario: m5ScenarioSchema,
  })
  .strict();

/** Autorisation créée (saisie ou gabarit, §5.3). */
export const homologationAuthorizationCreated = defineEvent({
  ...v1,
  name: 'homologation.authorization.created',
  payload: authorizationScope,
});

/** Autorisation modifiée (avec motif). */
export const homologationAuthorizationUpdated = defineEvent({
  ...v1,
  name: 'homologation.authorization.updated',
  payload: authorizationScope,
});

/** Changement d'état d'une autorisation (§3.2). */
export const homologationAuthorizationStatusChanged = defineEvent({
  ...v1,
  name: 'homologation.authorization.status_changed',
  payload: z
    .object({
      authorizationId: uuidSchema,
      from: m5AuthStatusSchema,
      to: m5AuthStatusSchema,
      at: isoInstantSchema,
      dossierNumber: z.string().trim().min(1).max(64).optional(),
    })
    .strict(),
});

/** Autorisation délivrée : numéro (DIN ou licence), double vérification faite (REQ-M5-028). */
export const homologationAuthorizationIssued = defineEvent({
  ...v1,
  name: 'homologation.authorization.issued',
  payload: z
    .object({
      authorizationId: uuidSchema,
      subtype: m5AuthSubtypeSchema,
      number: z.string().trim().min(1).max(64),
      issuedAt: isoInstantSchema,
      expiresAt: isoInstantSchema.optional(),
    })
    .strict(),
});

/** Autorisation refusée (événement d'API). */
export const homologationAuthorizationRefused = defineEvent({
  ...v1,
  name: 'homologation.authorization.refused',
  payload: z.object({ authorizationId: uuidSchema, ...minimal }).strict(),
});

/** Événement d'horloge de norme (arrêt, reprise ; événement d'API). */
export const homologationStandardClockChanged = defineEvent({
  ...v1,
  name: 'homologation.standard_clock.changed',
  payload: z.object({ authorizationId: uuidSchema, ...minimal }).strict(),
});

/** Norme de service dépassée (crédit de 25 % au frais attendu, prévision du jalon mise à jour). */
export const homologationStandardClockExceeded = defineEvent({
  ...v1,
  name: 'homologation.standard_clock.exceeded',
  payload: z
    .object({
      authorizationId: uuidSchema,
      standardCode: refCode,
      dueAt: isoInstantSchema,
      daysOver: z.number().int().positive(),
    })
    .strict(),
});

/** Monographie ou étiquette Biomed approuvée (preuve de `M5_LABEL_SYNC_LICENSOR_30D`). */
export const homologationLabellingUpdated = defineEvent({
  ...v1,
  name: 'homologation.labelling.updated',
  payload: z
    .object({
      productId: uuidSchema,
      presentationIds: z.array(uuidSchema),
      documentVersionId: uuidSchema,
      effectiveFrom: isoDateSchema,
      trigger: m5LabellingTriggerSchema,
    })
    .strict(),
});

const baseline = z
  .object({
    baselineId: uuidSchema,
    scenario: m5ScenarioSchema,
    version: z.number().int().positive(),
  })
  .strict();

/** Nouvelle version de plan de référence (`draft`). */
export const homologationBaselineCreated = defineEvent({
  ...v1,
  name: 'homologation.baseline.created',
  payload: baseline,
});

/** Plan de référence gelé (signature `approved`). */
export const homologationBaselineFrozen = defineEvent({
  ...v1,
  name: 'homologation.baseline.frozen',
  payload: baseline,
});

/** Jalon en glissement (écart > 0). */
export const homologationMilestoneSlipped = defineEvent({
  ...v1,
  name: 'homologation.milestone.slipped',
  payload: z
    .object({
      milestoneId: uuidSchema,
      planCode: refCode,
      baselineDate: isoDateSchema,
      oldForecast: isoDateSchema.optional(),
      newForecast: isoDateSchema,
      varianceDays: z.number().int(),
      critical: z.boolean(),
      wave: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .max(64)
        .optional(),
    })
    .strict(),
});

/** Jalon terminé. */
export const homologationMilestoneCompleted = defineEvent({
  ...v1,
  name: 'homologation.milestone.completed',
  payload: z.object({ milestoneId: uuidSchema, actualEndDate: isoDateSchema }).strict(),
});

/** Étape d'un dossier de concédant (sans conditions financières). */
export const homologationLicensorDealStageChanged = defineEvent({
  ...v1,
  name: 'homologation.licensor_deal.stage_changed',
  payload: z
    .object({
      dealId: uuidSchema,
      productId: uuidSchema,
      from: m5DealStageSchema,
      to: m5DealStageSchema,
    })
    .strict(),
});

/** Version de frais ou de norme proposée (événement d'API). */
export const homologationReferenceProposed = defineEvent({
  ...v1,
  name: 'homologation.reference.proposed',
  payload: z.object({ referenceId: uuidSchema, kind: m5ReferenceKindSchema, ...minimal }).strict(),
});

/** Version de frais ou de norme activée (2e personne, REQ-M5-028). */
export const homologationReferenceActivated = defineEvent({
  ...v1,
  name: 'homologation.reference.activated',
  payload: z
    .object({
      kind: m5ReferenceKindSchema,
      code: refCode,
      version: z.number().int().positive(),
      effectiveFrom: isoDateSchema,
    })
    .strict(),
});

/** Réponse d'une autorité consignée (événement d'API). */
export const homologationAuthorityQuestionAnswered = defineEvent({
  ...v1,
  name: 'homologation.authority_question.answered',
  payload: z.object({ questionId: uuidSchema, ...minimal }).strict(),
});

/** VAN recalculée (port de `model_d`). */
export const homologationNpvRecalculated = defineEvent({
  ...v1,
  name: 'homologation.npv.recalculated',
  payload: z
    .object({
      runId: uuidSchema,
      baseNpv: musd,
      deltaVsReference: musd,
      trigger: z.enum(['manual', 'milestone_slip', 'reference_change', 'system']),
    })
    .strict(),
});

const report = z.object({ reportId: uuidSchema, period, documentVersionId: uuidSchema }).strict();

/** Rapport mensuel rédigé (événement d'API). */
export const homologationReportDrafted = defineEvent({
  ...v1,
  name: 'homologation.report.drafted',
  payload: z.object({ reportId: uuidSchema, period, ...minimal }).strict(),
});

/** Rapport mensuel approuvé. */
export const homologationReportApproved = defineEvent({
  ...v1,
  name: 'homologation.report.approved',
  payload: report,
});

/** Rapport mensuel diffusé (lien seulement, sans PII). */
export const homologationReportDistributed = defineEvent({
  ...v1,
  name: 'homologation.report.distributed',
  payload: report,
});

/** Événements `homologation.*` (20). */
export const HOMOLOGATION_EVENTS = [
  homologationAuthorizationCreated,
  homologationAuthorizationUpdated,
  homologationAuthorizationStatusChanged,
  homologationAuthorizationIssued,
  homologationAuthorizationRefused,
  homologationStandardClockChanged,
  homologationStandardClockExceeded,
  homologationLabellingUpdated,
  homologationBaselineCreated,
  homologationBaselineFrozen,
  homologationMilestoneSlipped,
  homologationMilestoneCompleted,
  homologationLicensorDealStageChanged,
  homologationReferenceProposed,
  homologationReferenceActivated,
  homologationAuthorityQuestionAnswered,
  homologationNpvRecalculated,
  homologationReportDrafted,
  homologationReportApproved,
  homologationReportDistributed,
] as const;
