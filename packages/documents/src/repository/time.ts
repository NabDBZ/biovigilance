/**
 * Heure de l'Est (America/Toronto) : année civile de la numérotation, affichage des dates
 * (stockage en UTC, `CLAUDE.md` §2).
 *
 * @packageDocumentation
 */

/** Fuseau d'affichage. */
export const EASTERN_TIME_ZONE = 'America/Toronto';

/** Année civile, à l'heure de l'Est, d'un instant. */
export function easternYear(at: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: EASTERN_TIME_ZONE, year: 'numeric' }).format(at),
  );
}

/** Ajoute des années civiles (le 29 février devient le 28 février). */
export function addYears(at: Date, years: number): Date {
  const out = new Date(at.getTime());
  out.setUTCFullYear(out.getUTCFullYear() + years);
  if (out.getUTCDate() !== at.getUTCDate()) out.setUTCDate(0);
  return out;
}
