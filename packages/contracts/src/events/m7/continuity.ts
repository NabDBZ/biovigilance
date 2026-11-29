/**
 * Événements `continuity.*` de M7 (plan de continuité, §3.6 ; registre 04 §3.3). Sans PII.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import { m7ContinuityLevelSchema } from '../../m7/enums.js';
import { v1 } from './common.js';

const activation = z.object({ activationId: uuidSchema, level: m7ContinuityLevelSchema }).strict();

/** Plan de continuité activé (N1, N2 ou N3). */
export const continuityPlanActivated = defineEvent({
  ...v1,
  name: 'continuity.plan.activated',
  payload: activation,
});

/** Plan de continuité désactivé (retour : saisie rétrospective `retro_entry`). */
export const continuityPlanDeactivated = defineEvent({
  ...v1,
  name: 'continuity.plan.deactivated',
  payload: activation,
});

/** Événements `continuity.*` (2). */
export const CONTINUITY_EVENTS = [continuityPlanActivated, continuityPlanDeactivated] as const;
