/**
 * Événements `privacy.*` de M7 (Loi 25 : incidents de confidentialité, EFVP ; registre 04 §3.3).
 * Identifiants seulement : aucune donnée de l'incident ni des personnes touchées.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import { minimal, v1 } from './common.js';

/** Incident de confidentialité signalé. */
export const privacyIncidentReported = defineEvent({
  ...v1,
  name: 'privacy.incident.reported',
  payload: z.object({ incidentId: uuidSchema }).strict(),
});

/** Risque de préjudice sérieux conclu (jour 0 de `M7_PRIVACY_NOTICE`). */
export const privacyIncidentSeriousHarmAssessed = defineEvent({
  ...v1,
  name: 'privacy.incident.serious_harm_assessed',
  payload: z.object({ incidentId: uuidSchema }).strict(),
});

/** EFVP approuvée (événement d'API). */
export const privacyEfvpApproved = defineEvent({
  ...v1,
  name: 'privacy.efvp.approved',
  payload: z.object({ efvpId: uuidSchema, ...minimal }).strict(),
});

/** Événements `privacy.*` (3). */
export const PRIVACY_EVENTS = [
  privacyIncidentReported,
  privacyIncidentSeriousHarmAssessed,
  privacyEfvpApproved,
] as const;
