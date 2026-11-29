/**
 * Événements publiés par M5 : préfixes `homologation` et `regwatch` (04 §3.1, `m5/*`).
 *
 * @packageDocumentation
 */
import { HOMOLOGATION_EVENTS } from './homologation.js';
import { REGWATCH_EVENTS } from './regwatch.js';

export * from './homologation.js';
export * from './regwatch.js';

/** Tous les événements publiés par M5 (35 ; à déclarer dans `manifest.events` de M5). */
export const M5_EVENTS = [...HOMOLOGATION_EVENTS, ...REGWATCH_EVENTS] as const;

/** Nom d'un événement de M5. */
export type M5EventName = (typeof M5_EVENTS)[number]['name'];
