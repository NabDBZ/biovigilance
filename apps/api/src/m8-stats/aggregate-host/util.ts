/**
 * Utilitaires communs des lecteurs d'agrégats : masquage des dates postérieures à `asOf`
 * (reproductibilité), jours civils HE, écarts en jours. Aucune PII.
 *
 * @packageDocumentation
 */
import { dayAsOf, torontoDay } from '@biovigil/contracts/m8';

export { dayAsOf, torontoDay };

const DAY_MS = 86_400_000;

/** La date si elle est antérieure ou égale à `asOf`, sinon `null` (fait pas encore survenu). */
export function knownAt(at: Date | null | undefined, asOf: Date): Date | null {
  return at && at.getTime() <= asOf.getTime() ? at : null;
}

/** Écart en jours civils HE entre deux dates (`b − a`), ou `null` si l'une manque. */
export function dayDiff(a: Date | null | undefined, b: Date | null | undefined): number | null {
  const da = torontoDay(a);
  const db = torontoDay(b);
  if (!da || !db) return null;
  return Math.round((Date.parse(`${db}T00:00:00Z`) - Date.parse(`${da}T00:00:00Z`)) / DAY_MS);
}

/** Écart en heures entières (arrondi à l'heure inférieure), ou `null`. */
export function hoursDiff(a: Date | null | undefined, b: Date | null | undefined): number | null {
  if (!a || !b) return null;
  return Math.floor((b.getTime() - a.getTime()) / 3_600_000);
}

/** Nombre décimal Prisma ou nombre → nombre. */
export function num(v: { toNumber(): number } | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return typeof v === 'number' ? v : v.toNumber();
}

/** Jour `YYYY-MM` d'une date civile HE (mois d'un fait). */
export function monthOf(at: Date | null | undefined): string | null {
  const d = torontoDay(at);
  return d ? d.slice(0, 7) : null;
}
