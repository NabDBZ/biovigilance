/**
 * Intervalles de calcul de M8 (semaine, mois, trimestre, année) sur des dates civiles HE
 * (`YYYY-MM-DD`). Fonctions pures, sans horloge : le calcul est reproductible (REQ-M8-012).
 *
 * @packageDocumentation
 */
import type { M8Granularity } from '@biovigil/contracts/m8';

/** Intervalle borné (inclusif), éventuellement tronqué à la période demandée. */
export interface Bucket {
  /** `2027-01`, `2027-Q1`, `2027`, `2027-W02`. */
  bucket: string;
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Nombre de jours civils d'un intervalle inclusif. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS) + 1;
}

/** Écart en jours civils (`b − a`). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** Ajoute des jours civils. */
export function addDays(d: string, n: number): string {
  return fromMs(toMs(d) + n * DAY_MS);
}

/** Dernier jour du mois d'une date. */
function endOfMonth(d: string): string {
  const [y, m] = [Number(d.slice(0, 4)), Number(d.slice(5, 7))];
  return fromMs(Date.UTC(y, m, 0));
}

function isoWeek(d: string): string {
  const date = new Date(toMs(d));
  const dow = (date.getUTCDay() + 6) % 7; // lundi = 0
  date.setUTCDate(date.getUTCDate() - dow + 3); // jeudi de la semaine
  const week1 = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const w =
    1 +
    Math.round(
      ((date.getTime() - week1.getTime()) / DAY_MS - 3 + ((week1.getUTCDay() + 6) % 7)) / 7,
    );
  return `${date.getUTCFullYear()}-W${String(w).padStart(2, '0')}`;
}

/** Début et fin naturels de l'intervalle contenant `d`. */
function naturalBounds(d: string, g: M8Granularity): { bucket: string; from: string; to: string } {
  const y = d.slice(0, 4);
  const m = Number(d.slice(5, 7));
  switch (g) {
    case 'week': {
      const dow = (new Date(toMs(d)).getUTCDay() + 6) % 7;
      const from = addDays(d, -dow);
      return { bucket: isoWeek(d), from, to: addDays(from, 6) };
    }
    case 'month':
      return { bucket: d.slice(0, 7), from: `${d.slice(0, 7)}-01`, to: endOfMonth(d) };
    case 'quarter': {
      const q = Math.floor((m - 1) / 3);
      const first = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`;
      return {
        bucket: `${y}-Q${q + 1}`,
        from: first,
        to: endOfMonth(`${y}-${String(q * 3 + 3).padStart(2, '0')}-01`),
      };
    }
    case 'year':
      return { bucket: y, from: `${y}-01-01`, to: `${y}-12-31` };
  }
}

/** Intervalles successifs couvrant `[from, to]` (premier et dernier tronqués à la période). */
export function buckets(from: string, to: string, granularity: M8Granularity): Bucket[] {
  const out: Bucket[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard++ < 5000) {
    const b = naturalBounds(cursor, granularity);
    out.push({ bucket: b.bucket, from: b.from < from ? from : b.from, to: b.to > to ? to : b.to });
    cursor = addDays(b.to, 1);
  }
  return out;
}

/** Date civile HE d'un instant ISO. */
export function dayOfInstant(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}
