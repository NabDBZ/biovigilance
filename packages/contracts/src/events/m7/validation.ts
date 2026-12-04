/**
 * Événements `validation.*` de M7 (cycle de validation, §3.1 ; registre 04 §3.3). Sans PII.
 * `validation.release.approved` est consommé par M0 (§8.2) : le pipeline refuse un déploiement
 * sans lui ; `validation.connector.qualified` est consommé par M6.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { semverSchema, uuidSchema } from '../../common.js';
import { submissionAuthoritySchema, submissionChannelSchema } from '../../enums.js';
import { defineEvent } from '../define.js';
import { m7EnvironmentSchema, m7ReviewKindSchema } from '../../m7/enums.js';
import { minimal, v1 } from './common.js';

const count = z.number().int().nonnegative();
/** Empreinte git (SHA-1 ou SHA-256, hexadécimal). */
const gitHash = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/);
/** Code d'exigence `REQ-M<n>-NNN`, `REQ-IA-NNN` (fonction IA-01) ou `URS-NNN`. */
const reqCode = z.string().regex(/^(?:REQ-(?:M[0-8]|IA)-\d{3}|URS-\d{3})$/);

/** Exigence ajoutée, modifiée ou retirée (synchronisation des specs par la CI). */
export const validationRequirementChanged = defineEvent({
  ...v1,
  name: 'validation.requirement.changed',
  payload: z
    .object({
      code: reqCode,
      change: z.enum(['added', 'changed', 'withdrawn']),
      specGitBlob: gitHash,
    })
    .strict(),
});

/** Résultats de tests ingérés (JUnit de la CI). */
export const validationTestsIngested = defineEvent({
  ...v1,
  name: 'validation.tests.ingested',
  payload: z.object({ commitSha: gitHash, count, failed: count }).strict(),
});

/** Version candidate créée (événement d'API). */
export const validationReleaseCreated = defineEvent({
  ...v1,
  name: 'validation.release.created',
  payload: z.object({ releaseId: uuidSchema, ...minimal }).strict(),
});

/** Matrice de traçabilité générée (REQ ↔ URS ↔ spec ↔ test ↔ résultat ↔ version). */
export const validationTraceabilityGenerated = defineEvent({
  ...v1,
  name: 'validation.traceability.generated',
  payload: z
    .object({
      releaseId: uuidSchema,
      stats: z
        .object({
          reqTotal: count,
          covered: count,
          failing: count,
          uncovered: count,
          toConfirm: count,
        })
        .strict(),
    })
    .strict(),
});

/** VSR signé `approved` par l'AQ : mise en production autorisée. */
export const validationReleaseApproved = defineEvent({
  ...v1,
  name: 'validation.release.approved',
  payload: z
    .object({ releaseId: uuidSchema, version: semverSchema, vsrVersionId: uuidSchema })
    .strict(),
});

/** Connecteur de transmission qualifié (consommateur : M6). */
export const validationConnectorQualified = defineEvent({
  ...v1,
  name: 'validation.connector.qualified',
  payload: z
    .object({
      channel: submissionChannelSchema,
      authority: submissionAuthoritySchema,
      environment: m7EnvironmentSchema,
      validationRecordId: uuidSchema,
    })
    .strict(),
});

/** Élément d'inventaire des systèmes modifié (événement d'API). */
export const validationSystemUpdated = defineEvent({
  ...v1,
  name: 'validation.system.updated',
  payload: z.object({ systemId: uuidSchema, ...minimal }).strict(),
});

/** Revue d'exploitation terminée (périodique, piste d'audit, accès, restauration). */
export const validationPeriodicReviewCompleted = defineEvent({
  ...v1,
  name: 'validation.periodic_review.completed',
  payload: z.object({ reviewId: uuidSchema, kind: m7ReviewKindSchema, ...minimal }).strict(),
});

/** Événements `validation.*` (8). */
export const VALIDATION_EVENTS = [
  validationRequirementChanged,
  validationTestsIngested,
  validationReleaseCreated,
  validationTraceabilityGenerated,
  validationReleaseApproved,
  validationConnectorQualified,
  validationSystemUpdated,
  validationPeriodicReviewCompleted,
] as const;
