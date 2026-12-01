import { describe, expect, it } from 'vitest';
import {
  businessDaysFlagKey,
  deadlineComputationResultSchema,
  holidayExtensionFlagKey,
} from '@biovigil/contracts';
import {
  DEFAULT_ESCALATION,
  DeadlineComputationError,
  UnsupportedRuleShape,
  compute,
  computeDetailed,
  computeWithCalendar,
  createHolidayProvider,
  fractionLabel,
  isDeadlineComputationError,
  offsetLabel,
} from '../../src/index.js';
import { flags, rule } from './fixtures.js';

const holidays = createHolidayProvider([
  { calendar: 'CA_FED', date: '2027-07-01', approvedBy: 'approver' },
  { calendar: 'QC', date: '2027-06-24', approvedBy: 'approver' },
  { calendar: 'ON', date: '2027-08-02', approvedBy: null }, // non approuvé : ignoré
]);

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('aucune erreur levée');
}

describe('compute — formes', () => {
  it('le résultat de compute respecte le schéma strict du contrat', () => {
    const out = compute(rule({ kind: 'calendar_days', days: 15 }), { day0: '2027-01-10' });
    expect(deadlineComputationResultSchema.parse(out)).toEqual(out);
  });

  it('calendar_days : jour 0 = 1er mars, N = 15 → 16 mars 23:59:59 HE (M0 §6.1)', () => {
    expect(compute(rule({ kind: 'calendar_days', days: 15 }), { day0: '2027-03-01' }).dueAt).toBe(
      '2027-03-17T03:59:59Z',
    );
  });

  it('hours : exige day0At', () => {
    const err = catchError(() =>
      compute(rule({ kind: 'hours', hours: 24 }), { day0: '2027-01-10' }),
    );
    expect(isDeadlineComputationError(err, 'Day0AtRequired')).toBe(true);
  });

  it('hours : day0At doit tomber le jour 0 (heure de l’Est)', () => {
    const err = catchError(() =>
      compute(rule({ kind: 'hours', hours: 24 }), {
        day0: '2027-01-11',
        day0At: '2027-01-11T03:00:00Z', // 10 janvier 22:00 HNE
      }),
    );
    expect(isDeadlineComputationError(err, 'InvalidDeadlineInput')).toBe(true);
  });

  describe('business_days', () => {
    const r = rule({ kind: 'business_days', days: 5 }, { holidayCalendars: ['CA_FED', 'QC'] });

    it('sans flag approuvé : comptés en jours civils (défaut prudent)', () => {
      const d = computeDetailed(r, { day0: '2027-06-25' }, { holidays });
      expect(d.countedAs).toBe('calendar_days');
      expect(d.dueAt).toBe('2027-07-01T03:59:59Z'); // 30 juin
    });

    it('avec flag : fins de semaine et jours fériés fournis exclus', () => {
      const d = computeDetailed(
        r,
        { day0: '2027-06-25' }, // vendredi
        { holidays, isFlagApproved: flags(businessDaysFlagKey(r.code)) },
      );
      // 28, 29, 30 juin, (1er juillet férié), 2 juillet, (3-4 fin de semaine), 5 juillet.
      expect(d.countedAs).toBe('business_days');
      expect(d.dueAt).toBe('2027-07-06T03:59:59Z');
    });

    it('avec flag et sans calendrier déclaré : seules les fins de semaine sont exclues', () => {
      const plain = rule({ kind: 'business_days', days: 1 });
      expect(
        compute(
          plain,
          { day0: '2027-06-25' },
          { isFlagApproved: flags(businessDaysFlagKey(plain.code)) },
        ).dueAt,
      ).toBe('2027-06-29T03:59:59Z'); // lundi 28 juin
    });

    it('avec flag : un jour férié non approuvé n’allonge pas le délai', () => {
      const on = rule({ kind: 'business_days', days: 1 }, { holidayCalendars: ['ON'] });
      expect(
        compute(
          on,
          { day0: '2027-07-30' }, // vendredi ; lundi 2 août non approuvé
          { holidays, isFlagApproved: flags(businessDaysFlagKey(on.code)) },
        ).dueAt,
      ).toBe('2027-08-03T03:59:59Z');
    });

    it('avec flag et calendrier déclaré mais aucun fournisseur : erreur typée', () => {
      const err = catchError(() =>
        compute(r, { day0: '2027-06-25' }, { isFlagApproved: flags(businessDaysFlagKey(r.code)) }),
      );
      expect(isDeadlineComputationError(err, 'HolidayCalendarRequired')).toBe(true);
    });
  });

  it('months : même quantième', () => {
    expect(compute(rule({ kind: 'months', months: 3 }), { day0: '2027-01-15' }).dueAt).toBe(
      '2027-04-16T03:59:59Z',
    );
  });

  describe('offset_before', () => {
    const r = rule({ kind: 'offset_before', amount: 30, unit: 'calendar_days' });

    it('au moins 30 jours avant la date cible', () => {
      expect(compute(r, { day0: '2027-09-30' }).dueAt).toBe('2027-09-01T03:59:59Z');
    });

    it('échéance déjà passée à la planification : dueAt = maintenant, escalade immédiate', () => {
      const now = new Date('2027-09-10T15:20:30.456Z');
      const d = computeDetailed(r, { day0: '2027-09-30' }, { now });
      expect(d.overdueAtPlanning).toBe(true);
      expect(d.rawDueAt).toBe('2027-09-01T03:59:59Z');
      expect(d.dueAt).toBe('2027-09-10T15:20:30Z');
      expect(d.reminders).toEqual([]);
      expect(d.escalations.map((e) => [e.level, e.at])).toEqual([
        [1, '2027-09-10T15:20:30Z'],
        [2, '2027-09-10T15:20:30Z'],
        [3, '2027-09-11T12:00:00Z'],
      ]);
    });

    it('échéance future avec now : fractions calculées depuis la planification', () => {
      const d = computeDetailed(
        rule(
          { kind: 'offset_before', amount: 10, unit: 'calendar_days' },
          { reminders: [{ atFraction: 0.5, to: [{ oncall: 'm4.oncall.rsd' }] }] },
        ),
        { day0: '2027-09-30' },
        { now: new Date('2027-09-10T03:59:59Z') },
      );
      expect(d.startAt).toBe('2027-09-10T03:59:59Z');
      expect(d.reminders).toEqual([
        {
          label: '50%',
          at: '2027-09-15T15:59:59Z',
          to: [{ oncall: 'm4.oncall.rsd' }],
          source: 'rule',
        },
      ]);
    });

    it('sans now, les rappels en fraction sont ignorés (début du délai inconnu)', () => {
      const d = computeDetailed(
        rule(
          { kind: 'offset_before', amount: 10, unit: 'calendar_days' },
          { reminders: [{ atFraction: 0.5, to: [{ owner: true }] }] },
        ),
        { day0: '2027-09-30' },
      );
      expect(d.startAt).toBeNull();
      expect(d.reminders).toEqual([]);
    });

    it('aucun report de jour férié pour offset_before, même avec flag', () => {
      const ext = rule(
        { kind: 'offset_before', amount: 2, unit: 'calendar_days' },
        { holidayPolicy: 'extend_to_next_business_day' },
      );
      const d = computeDetailed(
        ext,
        { day0: '2027-06-28' }, // cible lundi → samedi 26
        { isFlagApproved: flags(holidayExtensionFlagKey(ext.code)) },
      );
      expect(d.holidayExtended).toBe(false);
      expect(d.dueAt).toBe('2027-06-27T03:59:59Z');
    });
  });

  describe('anchor', () => {
    it('day_of_next_month : le 15 du mois suivant (y compris changement d’année)', () => {
      const r = rule({ kind: 'anchor', anchor: 'day_of_next_month', day: 15 });
      expect(compute(r, { day0: '2027-12-03' }).dueAt).toBe('2028-01-16T04:59:59Z');
      expect(compute(r, { day0: '2027-01-31' }).dueAt).toBe('2027-02-16T04:59:59Z');
    });

    it('day_of_next_month : un quantième inexistant est refusé (UnsupportedRuleShape)', () => {
      const r = rule({ kind: 'anchor', anchor: 'day_of_next_month', day: 31 });
      expect(compute(r, { day0: '2027-07-10' }).dueAt).toBe('2027-09-01T03:59:59Z');
      expect(() => compute(r, { day0: '2027-01-10' })).toThrow(UnsupportedRuleShape);
    });

    it('fixed_annual : première occurrence à compter du jour 0 inclus', () => {
      const r = rule({ kind: 'anchor', anchor: 'fixed_annual', day: 1, month: 10 });
      expect(compute(r, { day0: '2027-10-01' }).dueAt).toBe('2027-10-02T03:59:59Z');
      expect(compute(r, { day0: '2027-10-02' }).dueAt).toBe('2028-10-02T03:59:59Z');
      expect(compute(r, { day0: '2027-03-15' }).dueAt).toBe('2027-10-02T03:59:59Z');
    });

    it('fixed_annual sans mois ou au 29 février : UnsupportedRuleShape', () => {
      expect(() =>
        compute(rule({ kind: 'anchor', anchor: 'fixed_annual', day: 1 }), { day0: '2027-01-01' }),
      ).toThrow(UnsupportedRuleShape);
      expect(() =>
        compute(rule({ kind: 'anchor', anchor: 'fixed_annual', day: 29, month: 2 }), {
          day0: '2027-01-01',
        }),
      ).toThrow(UnsupportedRuleShape);
    });

    it('anchor avec report approuvé : un 15 tombant un dimanche passe au lundi', () => {
      const r = rule(
        { kind: 'anchor', anchor: 'day_of_next_month', day: 15 },
        { holidayPolicy: 'extend_to_next_business_day' },
      );
      // 15 août 2027 = dimanche.
      expect(
        compute(
          r,
          { day0: '2027-07-20' },
          { isFlagApproved: flags(holidayExtensionFlagKey(r.code)) },
        ).dueAt,
      ).toBe('2027-08-17T03:59:59Z');
    });
  });

  it('explicit : exige dueAt (DueAtRequired)', () => {
    const err = catchError(() => compute(rule({ kind: 'explicit' }), { day0: '2027-01-10' }));
    expect(isDeadlineComputationError(err, 'DueAtRequired')).toBe(true);
  });

  it('computeWithCalendar respecte la signature du contrat (aucun flag lu)', () => {
    const r = rule({ kind: 'business_days', days: 5 }, { holidayCalendars: ['QC'] });
    expect(computeWithCalendar(r, { day0: '2027-06-25' }, holidays).dueAt).toBe(
      '2027-07-01T03:59:59Z',
    );
    expect(computeWithCalendar(r, { day0: '2027-06-25' }).dueAt).toBe('2027-07-01T03:59:59Z');
  });
});

describe('compute — rappels et escalade', () => {
  it('règle courte (< 5 jours) : H-24 et H-4 au lieu de J-5, J-2, J0', () => {
    const d = computeDetailed(rule({ kind: 'hours', hours: 72 }), {
      day0: '2027-02-01',
      day0At: '2027-02-01T14:00:00Z',
    });
    expect(d.reminders.map((r) => [r.label, r.at, r.source])).toEqual([
      ['H-24', '2027-02-03T14:00:00Z', 'default_short'],
      ['H-4', '2027-02-04T10:00:00Z', 'default_short'],
    ]);
  });

  it('règle de 24 h : H-24 coïncide avec le début du délai et n’est pas planifié', () => {
    const d = computeDetailed(rule({ kind: 'hours', hours: 24 }), {
      day0: '2027-02-01',
      day0At: '2027-02-01T14:00:00Z',
    });
    expect(d.reminders.map((r) => r.label)).toEqual(['H-4']);
  });

  it('règle de 5 jours civils : J-5 (jour 0) tombe avant le début du délai et est omis', () => {
    const d = computeDetailed(rule({ kind: 'calendar_days', days: 5 }), { day0: '2027-02-01' });
    expect(d.reminders.map((r) => r.label)).toEqual(['J-2', 'J0']);
  });

  it('rappels de la règle : décalages en jours, heures, minutes et fractions, triés et dédoublonnés', () => {
    const d = computeDetailed(
      rule(
        { kind: 'hours', hours: 100 },
        {
          reminders: [
            { offset: 'PT-4H', to: [{ role: 'qp_rsd' }] },
            { atFraction: 0.75, to: [{ oncall: 'm4.oncall.rsd' }] },
            { offset: 'PT-30M', to: [{ owner: true }] },
            { atFraction: 0.5, to: [{ owner: true }] },
            { offset: 'PT-4H', to: [{ owner: true }] },
            { offset: 'P1D', to: [{ owner: true }] },
          ],
        },
      ),
      { day0: '2027-02-01', day0At: '2027-02-01T14:00:00Z' },
    );
    expect(d.reminders.map((r) => [r.label, r.at])).toEqual([
      ['50%', '2027-02-03T16:00:00Z'],
      ['75%', '2027-02-04T17:00:00Z'],
      ['H-4', '2027-02-05T14:00:00Z'],
      ['MIN-30', '2027-02-05T17:30:00Z'],
      ['J+1', '2027-02-06T13:00:00Z'],
    ]);
    expect(d.reminders[2]?.to).toEqual([{ role: 'qp_rsd' }]);
  });

  it('J0 n’est jamais placé après l’échéance (échéance explicite avant 08:00)', () => {
    const out = compute(rule({ kind: 'explicit' }), {
      day0: '2027-01-01',
      dueAt: '2027-02-01T11:30:00Z', // 06:30 HNE
    });
    expect(out.reminders.at(-1)).toEqual({ label: 'J0', at: '2027-02-01T11:30:00Z' });
  });

  it('rappels par défaut paramétrables (deadlines.default_reminders)', () => {
    const out = compute(
      rule({ kind: 'calendar_days', days: 30 }),
      { day0: '2027-01-01' },
      { defaultReminders: ['P-10D', 'P0D'] },
    );
    expect(out.reminders.map((r) => r.label)).toEqual(['J-10', 'J0']);
  });

  it('escalade par défaut : J-2 (propriétaire + pv_head), J0 = échéance (pv_head + qa), J+1 (direction)', () => {
    const d = computeDetailed(rule({ kind: 'calendar_days', days: 15 }), { day0: '2027-01-01' });
    expect(d.escalations).toEqual([
      { level: 1, label: 'J-2', at: '2027-01-14T13:00:00Z', to: DEFAULT_ESCALATION[0]?.to },
      { level: 2, label: 'J0', at: d.dueAt, to: [{ role: 'pv_head' }, { role: 'qa' }] },
      {
        level: 3,
        label: 'J+1',
        at: '2027-01-17T13:00:00Z',
        to: [],
        recipientsSetting: 'escalation.level3.recipients',
      },
    ]);
  });

  it('escalade déclarée par la règle', () => {
    const d = computeDetailed(
      rule(
        { kind: 'hours', hours: 24 },
        { escalation: [{ at: 'PT-2H', to: [{ role: 'qp_rsd' }] }] },
      ),
      { day0: '2027-02-01', day0At: '2027-02-01T14:00:00Z' },
    );
    expect(d.escalations).toEqual([
      { level: 1, label: 'H-2', at: '2027-02-02T12:00:00Z', to: [{ role: 'qp_rsd' }] },
    ]);
  });

  it('libellés', () => {
    expect(offsetLabel('P-5D')).toBe('J-5');
    expect(offsetLabel('P0D')).toBe('J0');
    expect(offsetLabel('PT-24H')).toBe('H-24');
    expect(offsetLabel('PT15M')).toBe('MIN+15');
    expect(fractionLabel(0.5)).toBe('50%');
    expect(fractionLabel(1 / 3)).toBe('33.33%');
    expect(() => offsetLabel('P1W')).toThrow(DeadlineComputationError);
  });
});

describe('compute — validation et erreurs', () => {
  it('règle invalide (schéma du contrat)', () => {
    const err = catchError(() =>
      compute(rule({ kind: 'calendar_days', days: 0 }), { day0: '2027-01-01' }),
    );
    expect(isDeadlineComputationError(err, 'InvalidDeadlineInput')).toBe(true);
    expect((err as DeadlineComputationError).code).toBe('VALIDATION');
    expect((err as DeadlineComputationError).details?.issues).toEqual(['computation.days']);
  });

  it('jour 0 inexistant ou instant mal formé', () => {
    expect(() => compute(rule({ kind: 'calendar_days', days: 1 }), { day0: '2027-02-30' })).toThrow(
      DeadlineComputationError,
    );
    expect(() =>
      compute(rule({ kind: 'explicit' }), { day0: '2027-02-01', dueAt: '2027-02-01 10:00' }),
    ).toThrow(DeadlineComputationError);
  });

  it('règle déclarée non représentable : UnsupportedRuleShape', () => {
    const err = catchError(() =>
      compute(
        rule({ kind: 'anchor', anchor: 'day_of_next_month', day: 1 }),
        { day0: '2027-01-31' },
        {
          unsupportedRules: {
            CORE_TEST_RULE: { shape: 'anchor (fin de mois)', reason: 'test', question: 'QO-86' },
          },
        },
      ),
    );
    expect(err).toBeInstanceOf(UnsupportedRuleShape);
    expect((err as UnsupportedRuleShape).kind).toBe('UnsupportedRuleShape');
    expect((err as UnsupportedRuleShape).details?.question).toBe('QO-86');
    expect((err as Error).message).toBe('VALIDATION'); // aucune donnée dans le message
  });

  it('isDeadlineComputationError rejette les autres erreurs', () => {
    expect(isDeadlineComputationError(new Error('x'))).toBe(false);
    expect(
      isDeadlineComputationError(new UnsupportedRuleShape({ rule: 'a', shape: 'b', reason: 'c' })),
    ).toBe(true);
  });
});
