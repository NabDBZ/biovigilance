/**
 * Cas d'acceptation du moteur d'échéances (M0 §13 « Moteur d'échéances », §14 M0-06 : 24 juin,
 * samedi, changement d'heure, 29 février). Calendriers synthétiques fournis en entrée.
 */
import { describe, expect, it } from 'vitest';
import { holidayExtensionFlagKey } from '@biovigil/contracts';
import { compute, computeDetailed, createHolidayProvider } from '../../src/index.js';
import { flags, rule } from './fixtures.js';

const QC_TEST_CALENDAR = createHolidayProvider([
  { calendar: 'QC', date: '2027-06-24', approvedBy: 'test-approver' },
  { calendar: 'CA_FED', date: '2027-12-27', approvedBy: 'test-approver' },
]);

describe('M0 §13 — Moteur d’échéances', () => {
  it('@REQ-M0-064 @REQ-M0-065 15 jours civils, politique none : 2027-06-24 23:59:59 HE malgré la Fête nationale', () => {
    const r = rule({ kind: 'calendar_days', days: 15 }, { holidayCalendars: ['QC'] });
    const out = compute(
      r,
      { day0: '2027-06-09' },
      {
        holidays: QC_TEST_CALENDAR,
        // Même un flag approuvé ne reporte rien si la règle déclare `none`.
        isFlagApproved: flags(holidayExtensionFlagKey(r.code)),
      },
    );
    // Juin : heure avancée de l'Est (UTC−4).
    expect(out.dueAt).toBe('2027-06-25T03:59:59Z');
  });

  it('@REQ-M0-065 report activé par flag : échéance brute un samedi → lundi suivant', () => {
    const r = rule(
      { kind: 'calendar_days', days: 15 },
      { holidayPolicy: 'extend_to_next_business_day', holidayCalendars: ['QC'] },
    );
    const detail = computeDetailed(
      r,
      { day0: '2027-06-11' },
      { holidays: QC_TEST_CALENDAR, isFlagApproved: flags(holidayExtensionFlagKey(r.code)) },
    );
    expect(detail.rawDueAt).toBe('2027-06-27T03:59:59Z'); // samedi 26 juin 23:59:59 HE
    expect(detail.dueAt).toBe('2027-06-29T03:59:59Z'); // lundi 28 juin 23:59:59 HE
    expect(detail.holidayExtended).toBe(true);
  });

  it('@REQ-M0-065 report : le lundi suivant férié pousse au mardi', () => {
    const r = rule(
      { kind: 'calendar_days', days: 10 },
      { holidayPolicy: 'extend_to_next_business_day', holidayCalendars: ['CA_FED'] },
    );
    const out = compute(
      r,
      { day0: '2027-12-15' }, // brut : samedi 25 décembre
      { holidays: QC_TEST_CALENDAR, isFlagApproved: flags(holidayExtensionFlagKey(r.code)) },
    );
    expect(out.dueAt).toBe('2027-12-29T04:59:59Z'); // mardi 28 décembre 23:59:59 HNE (UTC−5)
  });

  it('@REQ-M0-065 report déclaré mais flag non approuvé : aucun report (défaut prudent)', () => {
    const r = rule(
      { kind: 'calendar_days', days: 15 },
      { holidayPolicy: 'extend_to_next_business_day', holidayCalendars: ['QC'] },
    );
    const detail = computeDetailed(r, { day0: '2027-06-11' }, { holidays: QC_TEST_CALENDAR });
    expect(detail.dueAt).toBe('2027-06-27T03:59:59Z');
    expect(detail.holidayExtended).toBe(false);
  });

  it('@REQ-M0-066 échéance fixée par l’autorité : la date de la lettre, rappels J-5, J-2, J0', () => {
    const out = compute(
      rule({ kind: 'explicit' }),
      { day0: '2027-04-01', dueAt: '2027-05-03T21:00:00Z' }, // 17:00 HAE
    );
    expect(out.dueAt).toBe('2027-05-03T21:00:00Z');
    expect(out.reminders).toEqual([
      { label: 'J-5', at: '2027-04-28T12:00:00Z' },
      { label: 'J-2', at: '2027-05-01T12:00:00Z' },
      { label: 'J0', at: '2027-05-03T12:00:00Z' },
    ]);
  });

  describe('changement d’heure (America/Toronto)', () => {
    it('heures : 24 h à cheval sur le passage à l’heure avancée (14 mars 2027) = 24 h réelles', () => {
      const out = compute(rule({ kind: 'hours', hours: 24 }), {
        day0: '2027-03-13',
        day0At: '2027-03-13T17:00:00Z', // 12:00 HNE
      });
      expect(out.dueAt).toBe('2027-03-14T17:00:00Z'); // 13:00 HAE
    });

    it('heures : 72 h à cheval sur le retour à l’heure normale (7 novembre 2027)', () => {
      const out = compute(rule({ kind: 'hours', hours: 72 }), {
        day0: '2027-11-05',
        day0At: '2027-11-05T13:30:45Z', // tronqué à la minute
      });
      expect(out.dueAt).toBe('2027-11-08T13:30:00Z');
    });

    it('jours civils : la fin de journée suit le fuseau du jour d’échéance', () => {
      // Jour 0 en HNE, échéance en HAE.
      expect(compute(rule({ kind: 'calendar_days', days: 5 }), { day0: '2027-03-10' }).dueAt).toBe(
        '2027-03-16T03:59:59Z',
      );
      // Jour 0 en HAE, échéance en HNE.
      expect(compute(rule({ kind: 'calendar_days', days: 5 }), { day0: '2027-11-03' }).dueAt).toBe(
        '2027-11-09T04:59:59Z',
      );
    });

    it('rappels J-x à 08:00 HE de part et d’autre du changement d’heure', () => {
      const out = compute(rule({ kind: 'calendar_days', days: 15 }), { day0: '2027-03-01' });
      expect(out.dueAt).toBe('2027-03-17T03:59:59Z'); // 16 mars 23:59:59 HAE
      expect(out.reminders).toEqual([
        { label: 'J-5', at: '2027-03-11T13:00:00Z' }, // 08:00 HNE
        { label: 'J-2', at: '2027-03-14T12:00:00Z' }, // 08:00 HAE (jour du changement)
        { label: 'J0', at: '2027-03-16T12:00:00Z' },
      ]);
    });
  });

  describe('29 février', () => {
    it('mois : 2028-02-29 + 12 mois → 2029-02-28 (dernier jour du mois)', () => {
      expect(compute(rule({ kind: 'months', months: 12 }), { day0: '2028-02-29' }).dueAt).toBe(
        '2029-03-01T04:59:59Z',
      );
    });

    it('mois : 31 janvier + 1 mois → 28 ou 29 février', () => {
      expect(compute(rule({ kind: 'months', months: 1 }), { day0: '2027-01-31' }).dueAt).toBe(
        '2027-03-01T04:59:59Z',
      );
      expect(compute(rule({ kind: 'months', months: 1 }), { day0: '2028-01-31' }).dueAt).toBe(
        '2028-03-01T04:59:59Z',
      );
    });

    it('jours civils : le 29 février compte comme un jour', () => {
      expect(compute(rule({ kind: 'calendar_days', days: 15 }), { day0: '2028-02-20' }).dueAt).toBe(
        '2028-03-07T04:59:59Z', // 6 mars 2028 23:59:59 HNE
      );
    });

    it('offset_before 6 mois : 31 août → 29 février (année bissextile) ou 28 février', () => {
      const r = rule({ kind: 'offset_before', amount: 6, unit: 'months' });
      expect(compute(r, { day0: '2028-08-31' }).dueAt).toBe('2028-03-01T04:59:59Z');
      expect(compute(r, { day0: '2027-08-31' }).dueAt).toBe('2027-03-01T04:59:59Z');
    });
  });
});
