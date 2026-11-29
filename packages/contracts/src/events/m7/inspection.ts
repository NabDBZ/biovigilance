/**
 * Événements `inspection.*` de M7 (inspection BPV, §3.5 ; registre 04 §3.3). Les sessions
 * inspecteur sont tenues par M0 (INT-08) ; M7 trace le lien avec l'inspection. Sans PII.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import { minimal, v1 } from './common.js';

const session = z
  .object({ sessionId: uuidSchema, inspectionId: uuidSchema.optional(), ...minimal })
  .strict();

/** Session inspecteur ouverte (déléguée à M0). */
export const inspectionSessionStarted = defineEvent({
  ...v1,
  name: 'inspection.session.started',
  payload: session,
});

/** Session inspecteur révoquée. */
export const inspectionSessionRevoked = defineEvent({
  ...v1,
  name: 'inspection.session.revoked',
  payload: session,
});

/** Observation d'inspection consignée (risque 1, 2 ou 3 ; catégorie GUI-0063). */
export const inspectionObservationRecorded = defineEvent({
  ...v1,
  name: 'inspection.observation.recorded',
  payload: z
    .object({
      inspectionId: uuidSchema,
      riskLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      category: z
        .string()
        .regex(/^[a-z][a-z0-9_]*$/)
        .max(64),
    })
    .strict(),
});

/** Événements `inspection.*` (3). */
export const INSPECTION_EVENTS = [
  inspectionSessionStarted,
  inspectionSessionRevoked,
  inspectionObservationRecorded,
] as const;
