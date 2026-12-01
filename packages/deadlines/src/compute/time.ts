/**
 * Arithmétique de dates locales (America/Toronto) et conversion vers UTC.
 *
 * Choix technique : API `Intl` native de Node (ICU complet), sans dépendance. Les
 * bibliothèques candidates (`luxon`, `date-fns-tz`, polyfill `Temporal`) s'appuient toutes sur
 * `Intl` et sur la même base tz d'ICU : elles n'ajoutent aucune exactitude, seulement une
 * dépendance à épingler et à qualifier. Le calcul n'utilise jamais le fuseau de la machine
 * (tests exécutés avec `TZ=Asia/Kolkata`).
 *
 * Les dates civiles (`IsoDate`) sont manipulées comme des jours UTC abstraits (aucun fuseau) ;
 * seule la conversion « heure murale à Toronto → instant UTC » consulte la base tz.
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant } from '@biovigil/contracts';

/** Fuseau d'affichage et de calcul des échéances (`CLAUDE.md` §2). */
export const DEADLINE_TIME_ZONE = 'America/Toronto';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE };

/** Date civile décomposée. */
export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Décompose une `IsoDate` ; `null` si le format est invalide ou la date inexistante. */
export function parseIsoDate(value: string): CivilDate | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

/** Formate une date civile en `YYYY-MM-DD`. */
export function formatIsoDate(d: CivilDate): IsoDate {
  return `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(
    d.day,
  ).padStart(2, '0')}`;
}

/** Nombre de jours du mois (`month` de 1 à 12). */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toEpochDay(d: CivilDate): number {
  return Math.round(Date.UTC(d.year, d.month - 1, d.day) / MS_PER_DAY);
}

function fromEpochDay(n: number): CivilDate {
  const date = new Date(n * MS_PER_DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** Ajoute `n` jours civils (négatif permis). */
export function addDays(d: CivilDate, n: number): CivilDate {
  return fromEpochDay(toEpochDay(d) + n);
}

/** Écart en jours civils `b − a`. */
export function diffDays(a: CivilDate, b: CivilDate): number {
  return toEpochDay(b) - toEpochDay(a);
}

/**
 * Ajoute `n` mois (négatif permis) en gardant le quantième ; s'il n'existe pas dans le mois
 * d'arrivée, prend le dernier jour de ce mois (M0 §6.1 : « dernier jour du mois » pour `months`,
 * « jour précédent » pour `offset_before`, ce qui revient au même).
 */
export function addMonths(d: CivilDate, n: number): CivilDate {
  const total = d.year * 12 + (d.month - 1) + n;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

/** Jour de la semaine ISO (1 = lundi … 7 = dimanche). */
export function isoWeekday(d: CivilDate): number {
  const w = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Vrai pour le samedi et le dimanche. */
export function isWeekend(d: CivilDate): boolean {
  return isoWeekday(d) >= 6;
}

/** Compare deux dates civiles (négatif, nul ou positif). */
export function compareDates(a: CivilDate, b: CivilDate): number {
  return toEpochDay(a) - toEpochDay(b);
}

let formatter: Intl.DateTimeFormat | undefined;

function zoneFormatter(): Intl.DateTimeFormat {
  formatter ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: DEADLINE_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return formatter;
}

/** Heure murale à Toronto. */
export interface WallTime extends CivilDate {
  hour: number;
  minute: number;
  second: number;
}

/** Heure murale à Toronto de l'instant `epochMs` (secondes tronquées). */
export function toTorontoWallTime(epochMs: number): WallTime {
  const parts: Record<string, number> = {};
  for (const p of zoneFormatter().formatToParts(new Date(epochMs))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year as number,
    month: parts.month as number,
    day: parts.day as number,
    hour: parts.hour as number,
    minute: parts.minute as number,
    second: parts.second as number,
  };
}

/** Date locale (Toronto) de l'instant `epochMs`. */
export function torontoDateOf(epochMs: number): CivilDate {
  const w = toTorontoWallTime(epochMs);
  return { year: w.year, month: w.month, day: w.day };
}

function wallAsUtc(w: WallTime): number {
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
}

/** Décalage de Toronto par rapport à UTC à l'instant `epochMs`, en millisecondes. */
function offsetAt(epochMs: number): number {
  const truncated = Math.floor(epochMs / 1000) * 1000;
  return wallAsUtc(toTorontoWallTime(truncated)) - truncated;
}

/**
 * Instant UTC correspondant à une heure murale à Toronto.
 *
 * - Heure ambiguë (retour à l'heure normale, 01:00-02:00 répétée) : la **première** occurrence
 *   (la plus tôt, donc la plus prudente) ;
 * - heure inexistante (passage à l'heure avancée, 02:00-03:00) : avancée de la durée du saut
 *   (02:30 → 03:30 HAE), comme la désambiguïsation `compatible` de Temporal.
 */
export function torontoWallTimeToEpoch(w: WallTime): number {
  const naive = wallAsUtc(w);
  const before = offsetAt(naive - MS_PER_DAY);
  const after = offsetAt(naive + MS_PER_DAY);
  const candidates = [naive - before, naive - after].filter(
    (utc) => wallAsUtc(toTorontoWallTime(utc)) === naive,
  );
  if (candidates.length > 0) return Math.min(...candidates);
  return naive - before;
}

/** 23:59:59 HE du jour `d`, en millisecondes UTC. */
export function endOfTorontoDay(d: CivilDate): number {
  return torontoWallTimeToEpoch({ ...d, hour: 23, minute: 59, second: 59 });
}

/** 00:00:00 HE du jour `d`, en millisecondes UTC. */
export function startOfTorontoDay(d: CivilDate): number {
  return torontoWallTimeToEpoch({ ...d, hour: 0, minute: 0, second: 0 });
}

/** Instant ISO 8601 UTC à la seconde, sans fraction (`2027-06-25T03:59:59Z`). */
export function formatInstant(epochMs: number): IsoInstant {
  return new Date(Math.floor(epochMs / 1000) * 1000).toISOString().replace('.000Z', 'Z');
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** Analyse un instant ISO 8601 UTC (suffixe `Z`) ; `null` s'il est invalide. */
export function parseInstant(value: string): number | null {
  if (!ISO_INSTANT.test(value)) return null;
  const ms = Date.parse(value);
  // Refuse les dates normalisées par le moteur JS (ex. 31 février → 3 mars).
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    return null;
  }
  return ms;
}
