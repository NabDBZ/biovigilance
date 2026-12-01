/**
 * Tâche de repli de M6 (lot M6-20 ; `M6_FALLBACK_SWITCH`) : toutes les 5 minutes, demande à l'API
 * de créer les tâches de repli manquantes pour les pannes ouvertes dont une échéance amont tombe
 * dans moins de 24 h. Aucune transmission n'est lancée par le travailleur : le repli reste une
 * décision humaine (`POST /transmissions/{id}/fallback`).
 *
 * @packageDocumentation
 */
import type { M6PeriodicJob } from '../scheduler.js';

/** Port vers l'API de M6 (`OutageService.checkThreatened`). */
export interface M6FallbackPort {
  checkThreatened(): Promise<readonly string[]>;
}

/** Période par défaut de la passe de repli. */
export const M6_FALLBACK_EVERY_MS = 5 * 60 * 1000;

/** Tâche périodique de repli. */
export function fallbackJob(
  port: M6FallbackPort,
  everyMs: number = M6_FALLBACK_EVERY_MS,
): M6PeriodicJob {
  return { name: 'm6-fallback-check', everyMs, run: () => port.checkThreatened() };
}
