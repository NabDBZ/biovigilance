/**
 * `@biovigil/deadlines` — moteur d'échéances réglementaires (M0 §6.1, §7.1.6).
 *
 * Lot M0-06 : calcul pur (`compute`, `computeDetailed`), fournisseur de jours fériés en
 * mémoire, horloges (`SystemClock`, `FakeClock`). La persistance, la planification, les rappels
 * envoyés et l'escalade effective relèvent du lot M0-45. Aucune règle de module n'est codée ici
 * (INT-17).
 *
 * @packageDocumentation
 */
export * from './compute/compute.js';
export * from './compute/errors.js';
export * from './compute/holiday-provider.js';
export * from './compute/registry-support.js';
export {
  DEADLINE_TIME_ZONE,
  endOfTorontoDay,
  formatInstant,
  startOfTorontoDay,
  torontoDateOf,
  torontoWallTimeToEpoch,
} from './compute/time.js';
export * from './clock/clock.js';
