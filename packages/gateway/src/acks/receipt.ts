/**
 * Réception officielle et jour réputé (REQ-M6-008, REQ-M6-009 ; INT-03, INT-09).
 *
 * - L'heure officielle de réception est l'horodatage de l'*ACK Receipt* de Santé Canada (CESG)
 *   ou de l'ACK E2B (Canada Vigilance), stocké en UTC.
 * - Jour réputé : date (heure de l'Est, America/Toronto) de la réception si elle tombe **avant
 *   17 h 00 min 00 s** un jour ouvrable de Santé Canada ; sinon le jour ouvrable suivant. Jours
 *   ouvrables : lundi au vendredi hors jours fériés `CA_FED` + `ON` du `HolidayProvider` de M0
 *   (liste à confirmer, QO-31).
 * - `metAt` (INT-03, CESG) : la plus tardive de la réception officielle et du début du jour
 *   réputé.
 *
 * @packageDocumentation
 */
import type { HolidayCalendar, HolidayProvider, IsoDate } from '@biovigil/contracts';
import { M6_HC_BUSINESS_CALENDARS, M6_HC_CUTOFF_LOCAL_TIME } from '@biovigil/contracts/m6';
import { startOfTorontoDay, torontoDateOf } from '@biovigil/deadlines';

const CALENDARS = [...M6_HC_BUSINESS_CALENDARS] as HolidayCalendar[];

function iso(d: { year: number; month: number; day: number }): IsoDate {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.year, 4)}-${p(d.month)}-${p(d.day)}` as IsoDate;
}

/** Minutes depuis minuit (heure de l'Est) de l'heure limite `17:00`. */
function cutoffMinutes(): number {
  const [h = '17', m = '00'] = M6_HC_CUTOFF_LOCAL_TIME.split(':');
  return Number(h) * 60 + Number(m);
}

/** Heure murale de Toronto (minutes depuis minuit) d'un instant. */
function torontoMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute') + get('second') / 60;
}

function isWeekend(date: IsoDate): boolean {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
}

/** Vrai si la date est un jour ouvrable de Santé Canada. */
export function isHcBusinessDay(date: IsoDate, holidays: HolidayProvider): boolean {
  return !isWeekend(date) && !holidays.isHoliday(date, CALENDARS);
}

/** Jour réputé de réception par Santé Canada (REQ-M6-009). */
export function deemedReceiptDate(receivedAt: Date, holidays: HolidayProvider): IsoDate {
  const local = iso(torontoDateOf(receivedAt.getTime()));
  if (isHcBusinessDay(local, holidays) && torontoMinutes(receivedAt) < cutoffMinutes()) {
    return local;
  }
  return holidays.nextBusinessDay(local, CALENDARS);
}

/** Preuve de respect d'une échéance amont (INT-03, CESG) : plus tardive des deux. */
export function receiptMetAt(hcOfficialReceiptAt: Date, deemed: IsoDate): Date {
  const [y, m, d] = deemed.split('-').map(Number) as [number, number, number];
  const start = startOfTorontoDay({ year: y, month: m, day: d });
  return new Date(Math.max(hcOfficialReceiptAt.getTime(), start));
}
