/**
 * Compte à rebours d’une échéance de M2 (fonction pure, testée) : à la minute pour les règles en
 * heures (48 h, 72 h), en jours pour les autres ; dépassement signalé ; ton de l'échéance selon
 * le temps restant (vert > 50 %, orange ≤ 50 %, rouge ≤ 25 % ou dépassée, M2 §9 écran 1 ; même règle que M4).
 *
 * @packageDocumentation
 */

/** Résultat du compte à rebours (clé i18n + valeurs). */
export interface Countdown {
  key: 'hoursMinutes' | 'days' | 'overdueHoursMinutes' | 'overdueDays';
  hours: number;
  minutes: number;
  days: number;
  tone: 'ok' | 'warning' | 'danger';
}

/**
 * Temps restant avant `dueAt` à l'instant `now`. `totalMs` : durée totale du délai (pour le ton) ;
 * à défaut, ton déduit du temps restant seul (≤ 24 h : orange, ≤ 6 h ou dépassé : rouge).
 */
export function countdown(dueAt: string, now: Date, hourly: boolean, totalMs?: number): Countdown {
  const left = Date.parse(dueAt) - now.getTime();
  const abs = Math.abs(left);
  const totalMinutes = Math.floor(abs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(abs / 86_400_000);
  const overdue = left < 0;
  let tone: Countdown['tone'] = 'ok';
  if (overdue) tone = 'danger';
  else if (totalMs && totalMs > 0) {
    const ratio = left / totalMs;
    tone = ratio <= 0.25 ? 'danger' : ratio <= 0.5 ? 'warning' : 'ok';
  } else if (left <= 6 * 3600_000) tone = 'danger';
  else if (left <= 24 * 3600_000) tone = 'warning';
  const key = hourly
    ? overdue
      ? 'overdueHoursMinutes'
      : 'hoursMinutes'
    : overdue
      ? 'overdueDays'
      : 'days';
  return { key, hours, minutes, days, tone };
}
