/**
 * `@biovigil/deadlines` — moteur d'échéances réglementaires (M0 §6.1, §7.1.6).
 *
 * - Lot M0-06 : calcul pur (`compute`, `computeDetailed`), fournisseur de jours fériés en
 *   mémoire, horloges (`SystemClock`, `FakeClock`). Aucune règle de module n'est codée ici
 *   (INT-17).
 * - Lot M0-45 : service persistant (`PrismaDeadlineService` : `schedule`, `markMet`, `waive`,
 *   `restart`, consultation), registre des règles des manifestes, travailleur planifié des
 *   manquements, rappels et escalades (`DeadlineScheduler`, `DeadlineSchedulerRunner` BullMQ),
 *   jours fériés par demande de changement (`PrismaHolidayRepository`). Les contrôleurs REST
 *   sont dans le sous-chemin `@biovigil/deadlines/nest`.
 *
 * @packageDocumentation
 */
export * from './compute/compute.js';
export * from './compute/errors.js';
export * from './compute/met-at.js';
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
export * from './service/db.js';
export * from './service/rules.js';
export * from './service/snapshot.js';
export * from './service/service.js';
export * from './service/entity-types.js';
export * from './scheduler/dispatcher.js';
export * from './scheduler/scheduler.js';
export * from './scheduler/runner.js';
export * from './holidays/repository.js';
