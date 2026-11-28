/**
 * Tests par propriétés (fast-check) du calcul des échéances.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  businessDaysFlagKey,
  holidayExtensionFlagKey,
  type HolidayCalendar,
  type IsoDate,
} from '@biovigil/contracts';
import {
  compute,
  computeDetailed,
  createHolidayProvider,
  formatInstant,
  torontoDateOf,
} from '../../src/index.js';
import { toTorontoWallTime } from '../../src/compute/time.js';
import { flags, rule } from './fixtures.js';

const MS_DAY = 86_400_000;
const FROM = Date.UTC(2020, 0, 1);
const TO = Date.UTC(2045, 11, 31);

/** Date civile arbitraire entre 2020 et 2045. */
const isoDate = fc
  .integer({ min: 0, max: Math.floor((TO - FROM) / MS_DAY) })
  .map((n) => new Date(FROM + n * MS_DAY).toISOString().slice(0, 10) as IsoDate);

function plusDays(date: IsoDate, n: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * MS_DAY).toISOString().slice(0, 10);
}

function weekday(date: IsoDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function localDate(instant: string): IsoDate {
  const d = torontoDateOf(Date.parse(instant));
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

function localTime(instant: string): string {
  const w = toTorontoWallTime(Date.parse(instant));
  return [w.hour, w.minute, w.second].map((v) => String(v).padStart(2, '0')).join(':');
}

/** Calendrier synthétique arbitraire (dates de test, aucun calendrier officiel). */
const syntheticHolidays = fc.uniqueArray(isoDate, { maxLength: 400 }).map((dates) =>
  dates.map((date, i) => ({
    calendar: (['CA_FED', 'QC', 'ON'] as const)[i % 3] as HolidayCalendar,
    date,
    approvedBy: 'synthetic',
  })),
);

describe('propriétés du calcul', () => {
  it('calendar_days : 23:59:59 HE du jour 0 + N, quel que soit le fuseau ou la saison', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 800 }), (day0, n) => {
        const out = compute(rule({ kind: 'calendar_days', days: n }), { day0 });
        expect(localDate(out.dueAt)).toBe(plusDays(day0, n));
        expect(localTime(out.dueAt)).toBe('23:59:59');
      }),
    );
  });

  it('calendar_days : croissant en N (un jour de plus = échéance plus tardive)', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 400 }), (day0, n) => {
        const a = compute(rule({ kind: 'calendar_days', days: n }), { day0 }).dueAt;
        const b = compute(rule({ kind: 'calendar_days', days: n + 1 }), { day0 }).dueAt;
        const delta = Date.parse(b) - Date.parse(a);
        // 24 h, ou 23 h / 25 h lors d'un changement d'heure.
        expect([23, 24, 25]).toContain(delta / 3_600_000);
      }),
    );
  });

  it('hours : exactement N h après day0At tronqué à la minute', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: FROM, max: TO }),
        fc.integer({ min: 1, max: 2000 }),
        (startMs, hours) => {
          const day0At = new Date(startMs).toISOString();
          const day0 = localDate(day0At);
          const out = compute(rule({ kind: 'hours', hours }), { day0, day0At });
          const floored = Math.floor(startMs / 60_000) * 60_000;
          expect(Date.parse(out.dueAt) - floored).toBe(hours * 3_600_000);
        },
      ),
    );
  });

  it('business_days sans flag = calendar_days (défaut prudent)', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 60 }), syntheticHolidays, (day0, n, rows) => {
        const holidays = createHolidayProvider(rows);
        const bd = compute(
          rule({ kind: 'business_days', days: n }, { holidayCalendars: ['CA_FED', 'QC', 'ON'] }),
          { day0 },
          { holidays },
        );
        const cd = compute(rule({ kind: 'calendar_days', days: n }), { day0 });
        expect(bd.dueAt).toBe(cd.dueAt);
      }),
    );
  });

  it('business_days avec flag : jour ouvrable, jamais plus tôt qu’en jours civils, N jours ouvrables comptés', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 40 }), syntheticHolidays, (day0, n, rows) => {
        const holidays = createHolidayProvider(rows);
        const calendars: HolidayCalendar[] = ['QC', 'ON'];
        const r = rule({ kind: 'business_days', days: n }, { holidayCalendars: calendars });
        const out = compute(
          r,
          { day0 },
          { holidays, isFlagApproved: flags(businessDaysFlagKey(r.code)) },
        );
        const due = localDate(out.dueAt);
        const isBusiness = (d: IsoDate) =>
          weekday(d) !== 0 && weekday(d) !== 6 && !holidays.isHoliday(d, calendars);
        expect(isBusiness(due)).toBe(true);
        let counted = 0;
        for (let d = plusDays(day0, 1); d <= due; d = plusDays(d, 1)) if (isBusiness(d)) counted++;
        expect(counted).toBe(n);
        const cd = compute(rule({ kind: 'calendar_days', days: n }), { day0 });
        expect(Date.parse(out.dueAt)).toBeGreaterThanOrEqual(Date.parse(cd.dueAt));
      }),
    );
  });

  it('report approuvé : premier jour ouvrable à compter de l’échéance brute, sinon inchangé', () => {
    fc.assert(
      fc.property(
        isoDate,
        fc.integer({ min: 1, max: 60 }),
        syntheticHolidays,
        fc.boolean(),
        (day0, n, rows, approved) => {
          const holidays = createHolidayProvider(rows);
          const r = rule(
            { kind: 'calendar_days', days: n },
            { holidayPolicy: 'extend_to_next_business_day', holidayCalendars: ['CA_FED'] },
          );
          const d = computeDetailed(
            r,
            { day0 },
            { holidays, isFlagApproved: flags(approved ? holidayExtensionFlagKey(r.code) : '') },
          );
          const raw = localDate(d.rawDueAt);
          const due = localDate(d.dueAt);
          if (!approved) {
            expect(d.dueAt).toBe(d.rawDueAt);
            return;
          }
          const isBusiness = (x: IsoDate) =>
            weekday(x) !== 0 && weekday(x) !== 6 && !holidays.isHoliday(x, ['CA_FED']);
          expect(isBusiness(due)).toBe(true);
          for (let x = raw; x < due; x = plusDays(x, 1)) expect(isBusiness(x)).toBe(false);
          expect(d.holidayExtended).toBe(raw !== due);
        },
      ),
    );
  });

  it('months : quantième conservé ou dernier jour du mois', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 60 }), (day0, n) => {
        const due = localDate(compute(rule({ kind: 'months', months: n }), { day0 }).dueAt);
        const [y, m, d] = day0.split('-').map(Number) as [number, number, number];
        const total = y * 12 + (m - 1) + n;
        const ty = Math.floor(total / 12);
        const tm = (total % 12) + 1;
        const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
        expect(due).toBe(
          `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`,
        );
      }),
    );
  });

  it('offset_before : jamais après la date cible moins N', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 400 }), (target, n) => {
        const out = compute(rule({ kind: 'offset_before', amount: n, unit: 'calendar_days' }), {
          day0: target,
        });
        expect(localDate(out.dueAt)).toBe(plusDays(target, -n));
      }),
    );
  });

  it('rappels : triés, uniques, après le début du délai ; J-x jamais après l’échéance ; déterministe', () => {
    fc.assert(
      fc.property(isoDate, fc.integer({ min: 1, max: 120 }), (day0, n) => {
        const r = rule({ kind: 'calendar_days', days: n });
        const a = computeDetailed(r, { day0 });
        expect(computeDetailed(r, { day0 })).toEqual(a);
        const times = a.reminders.map((x) => Date.parse(x.at));
        expect([...times].sort((x, y) => x - y)).toEqual(times);
        expect(new Set(a.reminders.map((x) => x.label)).size).toBe(a.reminders.length);
        for (const t of times) {
          expect(t).toBeLessThanOrEqual(Date.parse(a.dueAt));
          expect(t).toBeGreaterThan(Date.parse(a.startAt ?? formatInstant(0)));
        }
        expect(a.reminders.at(-1)?.label).toBe(n >= 5 ? 'J0' : 'H-4');
      }),
    );
  });
});
