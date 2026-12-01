/**
 * Tâche quotidienne de rapprochement de M6 (lot M6-21 ; `M6_RECONCILIATION_DAILY`) : à partir de
 * 06 h (heure de l'Est), demande à l'API le rapprochement de la veille (J-1). La passe de l'API
 * est idempotente par période : la tâche peut tourner toutes les 15 minutes sans doublon, et
 * rattrape un arrêt du travailleur.
 *
 * @packageDocumentation
 */
import type { M6PeriodicJob } from '../scheduler.js';

/** Port vers l'API de M6 (`ReconciliationService.run`). */
export interface M6ReconcilePort {
  run(): Promise<{ id: string; anomalies: readonly unknown[] }>;
}

/** Période par défaut de la tâche. */
export const M6_RECONCILE_EVERY_MS = 15 * 60 * 1000;

/** Heure (0-23, heure de l'Est) de `d`. */
export function torontoHour(d: Date): number {
  const h = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    hour12: false,
    hour: '2-digit',
  }).format(d);
  return Number(h) % 24;
}

/** Tâche périodique de rapprochement (06 h HE). */
export function reconcileJob(
  port: M6ReconcilePort,
  now: () => Date = () => new Date(),
  everyMs: number = M6_RECONCILE_EVERY_MS,
): M6PeriodicJob {
  return {
    name: 'm6-reconciliation-daily',
    everyMs,
    async run() {
      if (torontoHour(now()) < 6) return undefined;
      return port.run();
    },
  };
}
