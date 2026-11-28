/**
 * Fournisseur de jours fériés construit à partir des lignes `HolidayCalendarDay` fournies en
 * entrée (INT-09). Le moteur n'invente aucun jour férié : il ne connaît que les dates reçues.
 *
 * @packageDocumentation
 */
import type { HolidayCalendar, HolidayProvider, IsoDate } from '@biovigil/contracts';
import { DeadlineComputationError } from './errors.js';
import { addDays, formatIsoDate, isWeekend, parseIsoDate } from './time.js';

/** Ligne de calendrier (forme de `HolidayCalendarDay`, sans les libellés). */
export interface HolidayCalendarDayInput {
  calendar: HolidayCalendar;
  date: IsoDate;
  /** Approbateur ; une ligne non approuvée est ignorée sauf `includeUnapproved`. */
  approvedBy?: string | null;
}

/** Options du fournisseur. */
export interface HolidayProviderOptions {
  /**
   * Compter aussi les lignes non approuvées (affichage seulement). Défaut `false` : un jour
   * férié non approuvé allongerait un délai, ce qui n'est pas prudent.
   */
  includeUnapproved?: boolean;
}

/** Fournisseur de jours fériés en mémoire. */
export class InMemoryHolidayProvider implements HolidayProvider {
  private readonly days = new Map<HolidayCalendar, Set<IsoDate>>();

  constructor(rows: Iterable<HolidayCalendarDayInput>, options: HolidayProviderOptions = {}) {
    for (const row of rows) {
      if (parseIsoDate(row.date) === null) {
        throw new DeadlineComputationError(
          'InvalidDeadlineInput',
          'deadlines.errors.invalid_holiday',
          { calendar: row.calendar, date: row.date },
        );
      }
      if (!options.includeUnapproved && !row.approvedBy) continue;
      let set = this.days.get(row.calendar);
      if (!set) {
        set = new Set();
        this.days.set(row.calendar, set);
      }
      set.add(row.date);
    }
  }

  /** Vrai si `date` est fériée dans l'un des calendriers donnés. */
  isHoliday(date: IsoDate, calendars: HolidayCalendar[]): boolean {
    return calendars.some((c) => this.days.get(c)?.has(date) ?? false);
  }

  /** Premier jour ouvrable (ni fin de semaine, ni férié) **strictement après** `date`. */
  nextBusinessDay(date: IsoDate, calendars: HolidayCalendar[]): IsoDate {
    const start = parseIsoDate(date);
    if (!start) {
      throw new DeadlineComputationError('InvalidDeadlineInput', 'deadlines.errors.invalid_date', {
        date,
      });
    }
    let d = addDays(start, 1);
    while (isWeekend(d) || this.isHoliday(formatIsoDate(d), calendars)) d = addDays(d, 1);
    return formatIsoDate(d);
  }
}

/** Construit un {@link InMemoryHolidayProvider}. */
export function createHolidayProvider(
  rows: Iterable<HolidayCalendarDayInput>,
  options?: HolidayProviderOptions,
): InMemoryHolidayProvider {
  return new InMemoryHolidayProvider(rows, options);
}
