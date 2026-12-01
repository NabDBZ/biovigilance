/**
 * Créneaux d'exécution PubMed (REQ-M3-020, conditions d'utilisation du NCBI) : les gros travaux
 * (reprises d'historique) se font la fin de semaine ou entre 21 h et 5 h, heure de l'Est, en
 * semaine. Les exécutions régulières sont planifiées à 02 h HE (heures creuses).
 *
 * @packageDocumentation
 */

/** Heure de planification des exécutions régulières (HE). */
export const M3_RUN_HOUR_ET = 2;

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** Vrai si l'instant est en heures creuses du NCBI (fin de semaine, ou 21 h à 5 h HE). */
export function isNcbiOffPeak(at: Date): boolean {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return true;
  return hour >= 21 || hour < 5;
}
