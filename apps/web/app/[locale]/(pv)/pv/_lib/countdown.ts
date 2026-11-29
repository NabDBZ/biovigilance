/**
 * Compte à rebours **à la minute** des échéances de M1 (écrans §9.2 et §9.4). L'échéance (`dueAt`)
 * est toujours calculée par `@biovigil/deadlines` côté serveur ; ce module ne fait que présenter
 * le temps restant (jours, heures, minutes). Une échéance dépassée, même d'une minute, est en
 * retard (valeur prudente).
 *
 * @packageDocumentation
 */

/** Temps restant (ou de retard) découpé à la minute. */
export interface MinuteCountdown {
  overdue: boolean;
  days: number;
  hours: number;
  minutes: number;
  /** Total en minutes (positif). */
  totalMinutes: number;
  /** Urgence d'affichage : retard ou < 48 h = `danger`, < 5 j = `warning`. */
  tone: 'danger' | 'warning' | 'neutral';
}

/** Découpe l'écart entre `now` et `dueAt` (minutes entières, arrondi prudent vers le bas). */
export function minuteCountdown(dueAt: string | Date, now: Date = new Date()): MinuteCountdown {
  const due = typeof dueAt === 'string' ? new Date(dueAt) : dueAt;
  if (Number.isNaN(due.getTime())) throw new RangeError('Échéance invalide');
  const diffMs = due.getTime() - now.getTime();
  const overdue = diffMs < 0;
  const totalMinutes = Math.floor(Math.abs(diffMs) / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const tone =
    overdue || totalMinutes < 2 * 1440 ? 'danger' : totalMinutes < 5 * 1440 ? 'warning' : 'neutral';
  return { overdue, days, hours, minutes, totalMinutes, tone };
}
