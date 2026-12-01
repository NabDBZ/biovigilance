import { describe, expect, it } from 'vitest';
import { RULE_CODE_REGISTRY, type RuleRegistryEntry } from '@biovigil/contracts';
import {
  DeadlineComputationError,
  FakeClock,
  SystemClock,
  UNSUPPORTED_REGISTRY_RULES,
  createHolidayProvider,
  endOfTorontoDay,
  formatInstant,
  registryShapeSupport,
  startOfTorontoDay,
  torontoWallTimeToEpoch,
} from '../../src/index.js';
import { addMonths, isoWeekday, parseInstant, parseIsoDate } from '../../src/compute/time.js';

describe('registre des règles (04 §2)', () => {
  it('toutes les règles actives sont représentables (QO-86 résolue par anchor.atLocalTime)', () => {
    const unsupported = RULE_CODE_REGISTRY.filter(
      (e) => registryShapeSupport(e).status === 'unsupported',
    ).map((e) => e.code);
    expect(unsupported).toEqual(Object.keys(UNSUPPORTED_REGISTRY_RULES));
    expect(unsupported).toEqual([]);
    const monthEnd = RULE_CODE_REGISTRY.find((e) => e.code === 'M4_RSD_MONTH_END_COUNT')!;
    expect(registryShapeSupport(monthEnd)).toEqual({ status: 'supported', shape: 'anchor' });
  });

  it('une liste de refus explicite est respectée', () => {
    const monthEnd = RULE_CODE_REGISTRY.find((e) => e.code === 'M4_RSD_MONTH_END_COUNT')!;
    const detail = { shape: 'anchor', reason: 'test', question: 'QO-86' };
    expect(registryShapeSupport(monthEnd, { M4_RSD_MONTH_END_COUNT: detail })).toEqual({
      status: 'unsupported',
      detail,
    });
  });

  it('M1_HC_DOWNGRADE_STOP est une action (pas de calcul), non planifiée', () => {
    const stop = RULE_CODE_REGISTRY.find((e) => e.code === 'M1_HC_DOWNGRADE_STOP')!;
    expect(registryShapeSupport(stop)).toEqual({ status: 'not_scheduled', reason: 'action' });
  });

  it('les règles retirées, barrières, actions et classes de conservation ne sont pas planifiées', () => {
    for (const e of RULE_CODE_REGISTRY.filter((x) => x.status !== 'active')) {
      expect(registryShapeSupport(e)).toEqual({ status: 'not_scheduled', reason: e.status });
    }
  });

  it('une entrée active sans forme est refusée', () => {
    const entry = {
      ...(RULE_CODE_REGISTRY.find((e) => e.status === 'active') as RuleRegistryEntry),
      code: 'M9_FAKE',
      shape: null,
    };
    expect(registryShapeSupport(entry).status).toBe('unsupported');
  });

  it('une entrée active représentable donne sa forme', () => {
    const entry = RULE_CODE_REGISTRY.find(
      (e) => e.code === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
    ) as RuleRegistryEntry;
    expect(registryShapeSupport(entry)).toEqual({ status: 'supported', shape: 'calendar_days' });
  });
});

describe('horloges', () => {
  it('FakeClock : figée, réglable, avance seulement vers l’avant', () => {
    const clock = new FakeClock('2027-03-14T06:59:00Z');
    const t = clock.now();
    t.setTime(0); // copie : l'horloge n'est pas modifiée
    expect(clock.now().toISOString()).toBe('2027-03-14T06:59:00.000Z');
    clock.advance({ minutes: 1, seconds: 30, ms: 5 });
    expect(clock.now().toISOString()).toBe('2027-03-14T07:00:30.005Z');
    clock.advance({ days: 1, hours: 2 }).advance(1000);
    expect(clock.now().toISOString()).toBe('2027-03-15T09:00:31.005Z');
    clock.set(new Date('2028-02-29T12:00:00Z'));
    expect(clock.now().toISOString()).toBe('2028-02-29T12:00:00.000Z');
    expect(() => clock.advance(-1)).toThrow(RangeError);
    expect(() => clock.set('pas une date')).toThrow(RangeError);
    expect(new FakeClock().now().toISOString()).toBe('2027-01-01T13:00:00.000Z');
  });

  it('SystemClock : instant courant', () => {
    const before = Date.now();
    const now = new SystemClock().now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
  });
});

describe('fournisseur de jours fériés', () => {
  const provider = createHolidayProvider([
    { calendar: 'QC', date: '2027-06-24', approvedBy: 'x' },
    { calendar: 'QC', date: '2027-06-25', approvedBy: 'x' },
    { calendar: 'ON', date: '2027-08-02' },
  ]);

  it('isHoliday par calendrier ; lignes non approuvées ignorées par défaut', () => {
    expect(provider.isHoliday('2027-06-24', ['QC'])).toBe(true);
    expect(provider.isHoliday('2027-06-24', ['ON', 'CA_FED'])).toBe(false);
    expect(provider.isHoliday('2027-08-02', ['ON'])).toBe(false);
    const all = createHolidayProvider([{ calendar: 'ON', date: '2027-08-02' }], {
      includeUnapproved: true,
    });
    expect(all.isHoliday('2027-08-02', ['ON'])).toBe(true);
  });

  it('nextBusinessDay : strictement après, saute fins de semaine et fériés', () => {
    expect(provider.nextBusinessDay('2027-06-23', ['QC'])).toBe('2027-06-28');
    expect(provider.nextBusinessDay('2027-06-23', [])).toBe('2027-06-24');
    expect(() => provider.nextBusinessDay('2027-13-01', ['QC'])).toThrow(DeadlineComputationError);
  });

  it('refuse une date invalide', () => {
    expect(() =>
      createHolidayProvider([{ calendar: 'QC', date: '2027-02-30', approvedBy: 'x' }]),
    ).toThrow(DeadlineComputationError);
  });
});

describe('heure de l’Est', () => {
  it('heure inexistante (02:30 le jour du passage à l’heure avancée) → 03:30 HAE', () => {
    const ms = torontoWallTimeToEpoch({
      year: 2027,
      month: 3,
      day: 14,
      hour: 2,
      minute: 30,
      second: 0,
    });
    expect(formatInstant(ms)).toBe('2027-03-14T07:30:00Z');
  });

  it('heure ambiguë (01:30 le jour du retour à l’heure normale) → première occurrence (HAE)', () => {
    const ms = torontoWallTimeToEpoch({
      year: 2027,
      month: 11,
      day: 7,
      hour: 1,
      minute: 30,
      second: 0,
    });
    expect(formatInstant(ms)).toBe('2027-11-07T05:30:00Z');
  });

  it('début et fin de journée, jours de 23 h et de 25 h', () => {
    const d = { year: 2027, month: 3, day: 14 };
    expect(endOfTorontoDay(d) - startOfTorontoDay(d)).toBe(23 * 3_600_000 - 1000);
    const f = { year: 2027, month: 11, day: 7 };
    expect(endOfTorontoDay(f) - startOfTorontoDay(f)).toBe(25 * 3_600_000 - 1000);
  });

  it('analyse et arithmétique', () => {
    expect(parseIsoDate('2027-1-01')).toBeNull();
    expect(parseIsoDate('2027-00-10')).toBeNull();
    expect(parseIsoDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(parseInstant('2027-01-01T00:00:00+01:00')).toBeNull();
    expect(parseInstant('2027-02-31T00:00:00Z')).toBeNull();
    expect(parseInstant('2027-02-28T10:00:00.250Z')).toBe(Date.UTC(2027, 1, 28, 10, 0, 0, 250));
    expect(parseInstant('9999-99-99T99:99:99Z')).toBeNull();
    expect(addMonths({ year: 2027, month: 1, day: 31 }, -2)).toEqual({
      year: 2026,
      month: 11,
      day: 30,
    });
    expect(isoWeekday({ year: 2027, month: 6, day: 27 })).toBe(7);
  });
});
