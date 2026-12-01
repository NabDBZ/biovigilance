/**
 * Formes de `@biovigil/contracts` 0.2.0 (lot M0-59b) : `anchor.atLocalTime` (QO-86),
 * `ScheduleInput.notAfter` (plafond), rappels multiples `afterDay0`, et règles réelles des
 * modules qui les utilisent (M1, M4, M6). Calendriers et dates synthétiques.
 */
import { describe, expect, it } from 'vitest';
import {
  deadlineRuleDefSchema,
  holidayExtensionFlagKey,
  m1,
  m4,
  m6,
  scheduleInputSchema,
} from '@biovigil/contracts';
import {
  compute,
  computeDetailed,
  day0OffsetLabel,
  isDeadlineComputationError,
} from '../../src/index.js';
import { flags, rule } from './fixtures.js';

const M4_MONTH_END = m4.m4DeadlineRule('M4_RSD_MONTH_END_COUNT');
const M4_FOLLOWUP = m4.m4DeadlineRule('M4_RECALL_FOLLOWUP_NONRESPONDER');
const M1_RESUBMIT = m1.m1DeadlineRule('M1_HC_ACK_REJECT_RESUBMIT_1BD')!;

describe('anchor.atLocalTime (QO-86)', () => {
  const firstAt8 = rule({
    kind: 'anchor',
    anchor: 'day_of_next_month',
    day: 1,
    atLocalTime: '08:00',
  });

  it('1er du mois suivant à 08:00 HE au lieu de 23:59:59', () => {
    expect(compute(firstAt8, { day0: '2027-01-31' }).dueAt).toBe('2027-02-01T13:00:00Z');
    const endOfDay = rule({ kind: 'anchor', anchor: 'day_of_next_month', day: 1 });
    expect(compute(endOfDay, { day0: '2027-01-31' }).dueAt).toBe('2027-02-02T04:59:59Z');
  });

  it('heure de l’Est selon la saison (HNE UTC−5, HAE UTC−4)', () => {
    expect(compute(firstAt8, { day0: '2027-03-31' }).dueAt).toBe('2027-04-01T12:00:00Z');
    expect(compute(firstAt8, { day0: '2027-10-31' }).dueAt).toBe('2027-11-01T12:00:00Z');
    expect(compute(firstAt8, { day0: '2027-11-30' }).dueAt).toBe('2027-12-01T13:00:00Z');
    expect(compute(firstAt8, { day0: '2027-12-31' }).dueAt).toBe('2028-01-01T13:00:00Z');
  });

  it('changement d’heure : 02:30 inexistant → 03:30 HAE ; 01:30 ambigu → première occurrence', () => {
    const spring = rule({
      kind: 'anchor',
      anchor: 'fixed_annual',
      day: 14,
      month: 3,
      atLocalTime: '02:30',
    });
    expect(compute(spring, { day0: '2027-01-01' }).dueAt).toBe('2027-03-14T07:30:00Z');
    const fall = rule({
      kind: 'anchor',
      anchor: 'fixed_annual',
      day: 7,
      month: 11,
      atLocalTime: '01:30',
    });
    expect(compute(fall, { day0: '2027-01-01' }).dueAt).toBe('2027-11-07T05:30:00Z');
  });

  it('report approuvé : l’heure locale est conservée le jour ouvrable suivant', () => {
    const r = rule(
      { kind: 'anchor', anchor: 'day_of_next_month', day: 1, atLocalTime: '08:00' },
      { holidayPolicy: 'extend_to_next_business_day' },
    );
    // 1er août 2027 = dimanche.
    const d = computeDetailed(
      r,
      { day0: '2027-07-31' },
      { isFlagApproved: flags(holidayExtensionFlagKey(r.code)) },
    );
    expect(d.holidayExtended).toBe(true);
    expect(d.rawDueAt).toBe('2027-08-01T12:00:00Z');
    expect(d.dueAt).toBe('2027-08-02T12:00:00Z');
  });

  it('le délai d’une ancre court de day0At s’il est fourni', () => {
    const d = computeDetailed(firstAt8, { day0: '2027-01-31', day0At: '2027-01-31T05:00:00Z' });
    expect(d.startAt).toBe('2027-01-31T05:00:00Z');
    expect(computeDetailed(firstAt8, { day0: '2027-01-31' }).startAt).toBe('2027-02-01T05:00:00Z');
  });

  it('le contrat refuse une heure locale mal formée', () => {
    for (const atLocalTime of ['8:00', '24:00', '08:60', '08h00']) {
      const bad = rule({ kind: 'anchor', anchor: 'day_of_next_month', day: 1, atLocalTime });
      expect(deadlineRuleDefSchema.safeParse(bad).success, atLocalTime).toBe(false);
      const err = (() => {
        try {
          compute(bad, { day0: '2027-01-31' });
        } catch (e) {
          return e;
        }
      })();
      expect(isDeadlineComputationError(err, 'InvalidDeadlineInput'), atLocalTime).toBe(true);
    }
  });

  it('@REQ-M4-052 M4_RSD_MONTH_END_COUNT : 1er du mois suivant 08:00 HE, rappels H-24 et H-4', () => {
    expect(M4_MONTH_END.computation).toEqual({
      kind: 'anchor',
      anchor: 'day_of_next_month',
      day: 1,
      atLocalTime: '08:00',
    });
    // Jour 0 = dernier jour du mois, 00:00 HE.
    const d = computeDetailed(M4_MONTH_END, {
      day0: '2027-01-31',
      day0At: '2027-01-31T05:00:00Z',
    });
    expect(d.dueAt).toBe('2027-02-01T13:00:00Z');
    expect(d.reminders.map((r) => [r.label, r.at])).toEqual([
      ['H-24', '2027-01-31T13:00:00Z'],
      ['H-4', '2027-02-01T09:00:00Z'],
    ]);
    expect(d.escalations[0]).toMatchObject({ label: 'J-1', at: '2027-01-31T13:00:00Z' });
    // Fin octobre : le 1er novembre est encore en heure avancée.
    expect(compute(M4_MONTH_END, { day0: '2027-10-31' }).dueAt).toBe('2027-11-01T12:00:00Z');
  });
});

describe('ScheduleInput.notAfter (plafond)', () => {
  it('le contrat accepte notAfter, instant UTC', () => {
    const base = {
      rule: 'M1_HC_ACK_REJECT_RESUBMIT_1BD',
      entity: { module: 'm1', type: 'icsr_e2b_ack', id: '01890a5d-ac96-774b-bcce-b302099a8057' },
      day0: '2027-03-10',
    };
    expect(
      scheduleInputSchema.safeParse({ ...base, notAfter: '2027-03-11T17:00:00Z' }).success,
    ).toBe(true);
    expect(scheduleInputSchema.safeParse({ ...base, notAfter: '2027-03-11' }).success).toBe(false);
  });

  it('@REQ-M1-039 resoumission après rejet : 1 jour, et au plus tard l’échéance d’origine', () => {
    const free = computeDetailed(M1_RESUBMIT, { day0: '2027-03-10' });
    expect(free.dueAt).toBe('2027-03-12T04:59:59Z');
    expect(free.cappedByNotAfter).toBe(false);
    const capped = computeDetailed(M1_RESUBMIT, {
      day0: '2027-03-10',
      notAfter: '2027-03-11T17:00:00.900Z',
    });
    expect(capped.cappedByNotAfter).toBe(true);
    expect(capped.rawDueAt).toBe('2027-03-12T04:59:59Z');
    expect(capped.dueAt).toBe('2027-03-11T17:00:00Z');
    expect(capped.reminders.map((r) => [r.label, r.at])).toEqual([['J0', '2027-03-11T13:00:00Z']]);
    expect(capped.escalations[0]?.at).toBe('2027-03-11T17:00:00Z');
  });

  it('un plafond plus tardif ne change rien', () => {
    const d = computeDetailed(M1_RESUBMIT, {
      day0: '2027-03-10',
      notAfter: '2027-04-01T00:00:00Z',
    });
    expect(d.cappedByNotAfter).toBe(false);
    expect(d.dueAt).toBe('2027-03-12T04:59:59Z');
  });

  it('plafond avant le début du délai : rappels non filtrés, règle courte en durée', () => {
    const r = rule({ kind: 'calendar_days', days: 30 });
    const d = computeDetailed(r, { day0: '2027-01-10', notAfter: '2027-01-10T20:00:00Z' });
    expect(d.dueAt).toBe('2027-01-10T20:00:00Z');
    expect(d.startAt).toBeNull();
    // Règle longue de 30 j ramenée sous 5 j : pas de rappel « par défaut long ».
    const long = computeDetailed(r, { day0: '2027-01-10', notAfter: '2027-02-01T00:00:00Z' });
    expect(long.reminders.map((x) => x.label)).toEqual(['J-5', 'J-2', 'J0']);
  });

  it('s’applique aussi après la règle « déjà passée » d’offset_before et à la forme explicit', () => {
    const before = rule({ kind: 'offset_before', amount: 10, unit: 'calendar_days' });
    const d = computeDetailed(
      before,
      { day0: '2027-03-15', notAfter: '2027-03-20T12:00:00Z' },
      { now: new Date('2027-03-21T12:00:00Z') },
    );
    expect(d.overdueAtPlanning).toBe(true);
    expect(d.dueAt).toBe('2027-03-20T12:00:00Z');
    const explicit = compute(rule({ kind: 'explicit' }), {
      day0: '2027-03-01',
      dueAt: '2027-04-01T15:00:00Z',
      notAfter: '2027-03-31T15:00:00Z',
    });
    expect(explicit.dueAt).toBe('2027-03-31T15:00:00Z');
  });

  it('refuse un plafond invalide', () => {
    const err = (() => {
      try {
        compute(M1_RESUBMIT, { day0: '2027-03-10', notAfter: '2027-03-11 17:00' });
      } catch (e) {
        return e;
      }
    })();
    expect(isDeadlineComputationError(err, 'InvalidDeadlineInput')).toBe(true);
  });
});

describe('rappels multiples afterDay0', () => {
  it('libellés depuis le jour 0', () => {
    expect(day0OffsetLabel('P5D')).toBe('J0+5');
    expect(day0OffsetLabel('PT4H')).toBe('H0+4');
    expect(day0OffsetLabel('PT30M')).toBe('MIN0+30');
  });

  it('le contrat n’accepte qu’un décalage strictement positif', () => {
    for (const afterDay0 of ['P0D', 'P-5D', 'PT0H', 'P05D', '5D']) {
      const bad = rule(
        { kind: 'calendar_days', days: 2 },
        { reminders: [{ afterDay0, to: [{ owner: true }] }] },
      );
      expect(deadlineRuleDefSchema.safeParse(bad).success, afterDay0).toBe(false);
    }
  });

  it('@REQ-M4-009 M4_RECALL_FOLLOWUP_NONRESPONDER : relances à 2 j (échéance), 5 j et 10 j', () => {
    expect(M4_FOLLOWUP.computation).toEqual({ kind: 'calendar_days', days: 2 });
    // Jour 0 = 10 mars 2027 ; passage à l'heure avancée le 14 mars.
    const d = computeDetailed(M4_FOLLOWUP, { day0: '2027-03-10' });
    expect(d.dueAt).toBe('2027-03-13T04:59:59Z');
    expect(d.reminders.map((r) => [r.label, r.at])).toEqual([
      ['H-24', '2027-03-12T04:59:59Z'],
      ['H-4', '2027-03-13T00:59:59Z'],
      ['J0+5', '2027-03-15T12:00:00Z'],
      ['J0+10', '2027-03-20T12:00:00Z'],
    ]);
  });

  it('en heures : à partir de day0At (durée absolue), sinon de 00:00 HE du jour 0', () => {
    const r = rule(
      { kind: 'hours', hours: 24 },
      {
        reminders: [
          { afterDay0: 'PT6H', to: [{ owner: true }] },
          { afterDay0: 'PT30M', to: [{ owner: true }] },
        ],
      },
    );
    // 14 mars 2027, 01:00 HNE ; +6 h traverse le passage à l'heure avancée.
    const d = computeDetailed(r, { day0: '2027-03-14', day0At: '2027-03-14T06:00:00Z' });
    expect(d.reminders.map((x) => [x.label, x.at])).toEqual([
      ['MIN0+30', '2027-03-14T06:30:00Z'],
      ['H0+6', '2027-03-14T12:00:00Z'],
    ]);
    const explicit = rule(
      { kind: 'explicit' },
      { reminders: [{ afterDay0: 'PT30H', to: [{ owner: true }] }] },
    );
    // Sans day0At : 00:00 HNE du 10 janvier (05:00Z) + 30 h.
    const e = computeDetailed(explicit, { day0: '2027-01-10', dueAt: '2027-01-20T12:00:00Z' });
    expect(e.reminders.map((x) => x.at)).toEqual(['2027-01-11T11:00:00Z']);
  });
});

describe('offset_before des règles M6 (registre 04 §2 corrigé)', () => {
  it('@REQ-M6-005 M6_CERT_EXPIRY : jour 0 = notAfter, échéance J-7, rappels J-90, J-60, J-30, J-7', () => {
    const d = computeDetailed(m6.M6_CERT_EXPIRY, { day0: '2027-12-31' });
    expect(d.dueAt).toBe('2027-12-25T04:59:59Z');
    expect(d.reminders.map((r) => r.at)).toEqual([
      '2027-10-02T12:00:00Z',
      '2027-11-01T12:00:00Z',
      '2027-12-01T13:00:00Z',
      '2027-12-24T13:00:00Z',
    ]);
  });

  it('@REQ-M6-016 M6_DOSSIER_ID_WINDOW : jour 0 = plannedFilingDate, échéance J-10, ouverture J-56', () => {
    const d = computeDetailed(m6.M6_DOSSIER_ID_WINDOW, { day0: '2028-03-01' });
    expect(d.dueAt).toBe('2028-02-21T04:59:59Z');
    expect(d.reminders[0]?.at).toBe('2028-01-05T13:00:00Z');
  });
});
