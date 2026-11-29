/**
 * Dates de M5 : dates civiles `AAAA-MM-JJ` (jalons, dates d'effet) et instants UTC. L'affichage et
 * le « jour » réglementaire sont ceux de l'heure de l'Est (America/Toronto, CLAUDE.md §2).
 *
 * @packageDocumentation
 */

const TZ = 'America/Toronto';
const DAY_MS = 86_400_000;

/** Date civile `AAAA-MM-JJ`. */
export type IsoDay = string;

/** Jour civil (heure de l'Est) d'un instant. */
export function torontoDay(at: Date | string): IsoDay {
  const d = typeof at === 'string' ? new Date(at) : at;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function parts(day: IsoDay): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) throw new Error(`date invalide : ${day}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function fmt(y: number, m: number, d: number): IsoDay {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Date civile → minuit UTC (stockage `DateTime` des colonnes de date). */
export function dayToDate(day: IsoDay): Date {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Date stockée (minuit UTC) → date civile. */
export function dateToDay(d: Date): IsoDay {
  return d.toISOString().slice(0, 10);
}

/** Ajoute `n` jours civils. */
export function addDays(day: IsoDay, n: number): IsoDay {
  return dateToDay(new Date(dayToDate(day).getTime() + n * DAY_MS));
}

/** Ajoute `n` mois (jour borné à la fin du mois). */
export function addMonths(day: IsoDay, n: number): IsoDay {
  const [y, m, d] = parts(day);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return fmt(ny, nm, Math.min(d, last));
}

/** Écart `b − a` en jours civils. */
export function diffDays(a: IsoDay, b: IsoDay): number {
  return Math.round((dayToDate(b).getTime() - dayToDate(a).getTime()) / DAY_MS);
}

/** Plus tardive de deux dates civiles. */
export function maxDay(a: IsoDay, b: IsoDay): IsoDay {
  return a >= b ? a : b;
}

/** Fin de journée (23 h 59 min 59 s, heure de l'Est) d'une date civile, en instant UTC. */
export function endOfTorontoDay(day: IsoDay): Date {
  // On cherche l'instant UTC dont l'heure locale est 23:59:59 ce jour-là (−4 h ou −5 h).
  for (const offset of [4, 5]) {
    const candidate = new Date(dayToDate(day).getTime() + (23 + offset) * 3_600_000 + 3_599_000);
    if (torontoDay(candidate) === day && torontoDay(new Date(candidate.getTime() + 1000)) !== day) {
      return candidate;
    }
  }
  return new Date(dayToDate(day).getTime() + 28 * 3_600_000 - 1000);
}

/**
 * Conversion d'un mois du plan en date (P2, §3.1 ; convention de `timeline.json`) : fin = jour 0
 * + ⌊mois⌋ mois (+ 15 jours si demi-mois) − 1 jour ; début = jour 0 + ⌊mois⌋ mois (+ 15 j).
 */
export function planMonthToDay(day0: IsoDay, month: number, edge: 'start' | 'end'): IsoDay {
  const whole = Math.floor(month);
  const frac = month - whole;
  let d = addMonths(day0, whole);
  if (frac >= 0.5 - 1e-9) d = addDays(d, 15);
  else if (frac > 1e-9) d = addDays(d, Math.round(frac * 30));
  return edge === 'end' ? addDays(d, -1) : d;
}

/** Index de mois de `model_d.py` : janvier 2027 = 1 (P6, §3.1). */
export function modelMonthIndex(day: IsoDay): number {
  const [y, m] = parts(day);
  return (y - 2027) * 12 + m;
}
