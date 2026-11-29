/**
 * Temps de M1 : instants stockés en UTC (ISO 8601), dates civiles calculées à l'heure de l'Est
 * (America/Toronto) avec les fonctions du moteur `@biovigil/deadlines` (CLAUDE.md §2).
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant } from '@biovigil/contracts';
import { formatInstant, startOfTorontoDay, torontoDateOf } from '@biovigil/deadlines';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Millisecondes d'un instant ISO (lève si invalide). */
export function toMs(instant: IsoInstant | string): number {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) throw new RangeError('instant ISO invalide');
  return ms;
}

/** Date civile HE (AAAA-MM-JJ) d'un instant : c'est le « jour 0 » d'un `day0At`. */
export function torontoIsoDate(instant: IsoInstant | string): IsoDate {
  const d = torontoDateOf(toMs(instant));
  return `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}` as IsoDate;
}

/** Année civile HE d'un instant (numérotation BIO-ICSR-AAAA). */
export function torontoYear(instant: IsoInstant | string): number {
  return torontoDateOf(toMs(instant)).year;
}

/** Instant 00:00 HE d'une date civile (jour 0 imposé, DC-M3-01). */
export function startOfTorontoDate(date: IsoDate | string): IsoInstant {
  const [year = NaN, month = NaN, day = NaN] = date.split('-').map(Number);
  return formatInstant(startOfTorontoDay({ year, month, day })) as IsoInstant;
}

/** Nombre de jours civils HE entre deux instants (date de `b` − date de `a`). */
export function torontoCalendarDaysBetween(a: IsoInstant | string, b: IsoInstant | string): number {
  const da = torontoDateOf(toMs(a));
  const db = torontoDateOf(toMs(b));
  return Math.round(
    (Date.UTC(db.year, db.month - 1, db.day) - Date.UTC(da.year, da.month - 1, da.day)) /
      86_400_000,
  );
}

/** Ajoute `n` jours à une date civile. */
export function addIsoDays(date: IsoDate | string, n: number): IsoDate {
  const [y = NaN, m = NaN, d = NaN] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}` as IsoDate;
}

/** Le plus ancien de plusieurs instants (ignorés : `undefined`). */
export function earliest(
  ...instants: (IsoInstant | string | undefined | null)[]
): IsoInstant | undefined {
  const ms = instants.filter((i): i is string => Boolean(i)).map(toMs);
  return ms.length ? (new Date(Math.min(...ms)).toISOString() as IsoInstant) : undefined;
}

/** Le plus récent de plusieurs instants. */
export function latest(
  ...instants: (IsoInstant | string | undefined | null)[]
): IsoInstant | undefined {
  const ms = instants.filter((i): i is string => Boolean(i)).map(toMs);
  return ms.length ? (new Date(Math.max(...ms)).toISOString() as IsoInstant) : undefined;
}
