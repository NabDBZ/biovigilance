/**
 * Événements publiés par M7 : préfixes `validation`, `quality`, `training`, `inspection`,
 * `privacy` et `continuity` (04 §3.1, `m7/*`).
 *
 * @packageDocumentation
 */
import { CONTINUITY_EVENTS } from './continuity.js';
import { INSPECTION_EVENTS } from './inspection.js';
import { PRIVACY_EVENTS } from './privacy.js';
import { QUALITY_EVENTS } from './quality.js';
import { TRAINING_EVENTS } from './training.js';
import { VALIDATION_EVENTS } from './validation.js';

export * from './validation.js';
export * from './quality.js';
export * from './training.js';
export * from './inspection.js';
export * from './privacy.js';
export * from './continuity.js';

/** Tous les événements publiés par M7 (26 ; à déclarer dans `manifest.events` de M7). */
export const M7_EVENTS = [
  ...VALIDATION_EVENTS,
  ...QUALITY_EVENTS,
  ...TRAINING_EVENTS,
  ...INSPECTION_EVENTS,
  ...PRIVACY_EVENTS,
  ...CONTINUITY_EVENTS,
] as const;

/** Nom d'un événement de M7. */
export type M7EventName = (typeof M7_EVENTS)[number]['name'];
