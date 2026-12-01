/** Règles d'échéance et calculs codés de M2 (§6 ; couverture ≥ 90 % visée par M2-02). */
import { describe, expect, it } from 'vitest';
import * as m2 from '../../src/m2/index.js';

describe('REQ-M2-001 REQ-M2-002 computePeriods : périodes sans écart', () => {
  it('IBD au 15 juin : DLP le 14 juin ; période initiale depuis la 1re vente', () => {
    const p = m2.computePeriods('2026-03-10', '2020-06-15', 12, 3);
    expect(p).toEqual([
      { index: 1, start: '2026-03-10', end: '2026-06-14' },
      { index: 2, start: '2026-06-15', end: '2027-06-14' },
      { index: 3, start: '2027-06-15', end: '2028-06-14' },
    ]);
    expect(() => m2.validateNoGap(p)).not.toThrow();
  });

  it('1re vente le jour même de la DLP : période initiale d’un jour (DLP ≥ 1re vente)', () => {
    const p = m2.computePeriods('2026-06-14', '2020-06-15', 12, 2);
    expect(p[0]).toEqual({ index: 1, start: '2026-06-14', end: '2026-06-14' });
    expect(p[1]!.start).toBe('2026-06-15');
  });

  it('1re vente le jour anniversaire : période initiale de 12 mois', () => {
    const p = m2.computePeriods('2026-06-15', '2020-06-15', 12, 1);
    expect(p[0]).toEqual({ index: 1, start: '2026-06-15', end: '2027-06-14' });
  });

  it('ancre postérieure à la 1re vente et périodes de 6 mois', () => {
    const p = m2.computePeriods('2026-01-10', '2027-03-01', 6, 4);
    expect(p.map((x) => x.end)).toEqual(['2026-02-28', '2026-08-31', '2027-02-28', '2027-08-31']);
    expect(() => m2.validateNoGap(p)).not.toThrow();
  });

  it('ancre au 29 février et au 31 : pas de dérive des fins de mois', () => {
    const leap = m2.computePeriods('2025-01-01', '2024-02-29', 12, 3);
    expect(leap.map((x) => x.end)).toEqual(['2025-02-27', '2026-02-27', '2027-02-27']);
    const p = m2.computePeriods('2026-01-05', '2025-01-31', 6, 4);
    expect(p.map((x) => x.end)).toEqual(['2026-01-30', '2026-07-30', '2027-01-30', '2027-07-30']);
  });

  it('refuse des paramètres invalides', () => {
    expect(() => m2.computePeriods('2026-01-01', '2020-01-01', 13)).toThrow(RangeError);
    expect(() => m2.computePeriods('2026-01-01', '2020-01-01', 12, 0)).toThrow(RangeError);
    expect(() => m2.computePeriods('2026-02-30', '2020-01-01')).toThrow(RangeError);
    expect(() => m2.computePeriods('2026/01/01', '2020-01-01')).toThrow(RangeError);
  });
});

describe('REQ-M2-001 validateNoGap', () => {
  it('signale un écart, un chevauchement et une période inversée', () => {
    const periods = [
      { start: '2026-01-01', end: '2026-06-30' },
      { start: '2026-07-02', end: '2026-12-31' },
      { start: '2026-12-31', end: '2027-06-30' },
      { start: '2027-07-01', end: '2027-06-01' },
    ];
    const gaps = m2.findPeriodGaps(periods);
    expect(gaps.map((g) => g.kind)).toEqual(['gap', 'overlap', 'inverted']);
    expect(gaps[0]).toEqual({
      index: 2,
      expectedStart: '2026-07-01',
      actualStart: '2026-07-02',
      kind: 'gap',
    });
    expect(() => m2.validateNoGap(periods)).toThrow(m2.M2PeriodGapError);
    try {
      m2.validateNoGap(periods);
    } catch (err) {
      expect((err as m2.M2PeriodGapError).gaps).toHaveLength(3);
      expect((err as Error).message).toContain('gap avant la période 2');
    }
    expect(() => m2.validateNoGap([])).not.toThrow();
  });
});

describe('calculs élémentaires', () => {
  it('REQ-M2-021 addHoursUtc : 72 h réelles, y compris au passage à l’heure d’été', () => {
    // 12 mars 2027 01:00 HE (06:00 UTC) ; l’heure d’été débute le 14 mars 2027 à 02:00.
    expect(m2.addHoursUtc('2027-03-12T06:00:00.000Z', 72)).toBe('2027-03-15T06:00:00.000Z');
    expect(m2.addHoursUtc('2027-03-12T06:00:00Z', 0.5)).toBe('2027-03-12T06:30:00.000Z');
    expect(() => m2.addHoursUtc('2027-03-12T06:00:00', 1)).toThrow(RangeError);
    expect(() => m2.addHoursUtc('pas une date', 1)).toThrow(RangeError);
    expect(() => m2.addHoursUtc('2027-03-12T06:00:00Z', Number.NaN)).toThrow(RangeError);
  });

  it('dueCalendarDays : le jour 0 ne compte pas ; changements de mois et d’année', () => {
    expect(m2.dueCalendarDays('2027-01-01', 1)).toBe('2027-01-02');
    expect(m2.dueCalendarDays('2027-12-25', 14)).toBe('2028-01-08');
    expect(m2.dueCalendarDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(() => m2.dueCalendarDays('2027-01-01', 1.5)).toThrow(RangeError);
  });

  it('addMonthsToDate : même quantième, ou dernier jour du mois', () => {
    expect(m2.addMonthsToDate('2027-01-31', 1)).toBe('2027-02-28');
    expect(m2.addMonthsToDate('2027-03-31', -1)).toBe('2027-02-28');
    expect(m2.addMonthsToDate('2027-11-15', 3)).toBe('2028-02-15');
    expect(() => m2.addMonthsToDate('2027-01-31', 0.5)).toThrow(RangeError);
  });

  it('REQ-M2-009 asrFinalizeDays : 70 j, ou 90 j si la période dépasse 12 mois', () => {
    expect(m2.asrFinalizeDays({ start: '2026-06-15', end: '2027-06-14' })).toBe(70);
    expect(m2.asrFinalizeDays({ start: '2026-03-10', end: '2027-06-14' })).toBe(90);
  });
});

describe('règles M2 (registre 04 §2)', () => {
  it('valeurs du §6', () => {
    const c = (code: string) => m2.m2DeadlineRule(code)?.computation;
    expect(c('M2_HC_FOREIGN_ACTION_72H')).toEqual({ kind: 'hours', hours: 72 });
    expect(c('M2_HC_ASR_FINALIZE_70D')).toEqual({ kind: 'calendar_days', days: 70 });
    expect(c('M2_HC_HPRC_STANDARD')).toEqual({ kind: 'business_days', days: 25 });
    expect(c('M2_HC_CSO_PROSP_PASS_FINAL_48M')).toEqual({ kind: 'months', months: 48 });
    expect(c('M2_HC_ASR_DLP')).toEqual({ kind: 'explicit' });
    expect(m2.m2DeadlineRule('M2_HC_HPRC_STANDARD')?.holidayCalendars).toEqual(['CA_FED', 'QC']);
    expect(m2.m2DeadlineRule('M2_NOPE')).toBeUndefined();
    for (const r of m2.M2_DEADLINE_RULES) expect(r.holidayPolicy).toBe('none');
  });

  it('REQ-M2-021 rappels H+4 … H+68 et escalades à H+24 et H+48 de la règle 72 h', () => {
    const r = m2.m2DeadlineRule('M2_HC_FOREIGN_ACTION_72H')!;
    expect(r.reminders?.map((x) => ('afterDay0' in x ? x.afterDay0 : undefined))).toEqual([
      'PT4H',
      'PT24H',
      'PT48H',
      'PT60H',
      'PT68H',
    ]);
    expect(r.escalation?.map((x) => x.at)).toEqual(['PT-48H', 'PT-24H']);
  });

  it('variantes non représentables : valeur déclarée = celle de la règle', () => {
    for (const v of m2.M2_RULE_VARIANTS) {
      const comp = m2.m2DeadlineRule(v.rule)!.computation;
      expect(comp.kind).toBe(v.unit);
      expect('days' in comp ? comp.days : undefined).toBe(v.declared);
      expect(Math.min(...Object.values(v.values))).toBeLessThanOrEqual(v.declared);
    }
  });

  it('m2Rule refuse un code absent, d’un autre module, non actif ou d’une autre forme', () => {
    const spec = {
      computation: { kind: 'calendar_days', days: 1 } as const,
      evidenceKinds: ['entity_state' as const],
    };
    expect(() => m2.m2Rule('M2_NOT_IN_REGISTRY', spec)).toThrow(m2.M2RuleRegistryError);
    expect(() => m2.m2Rule('M3_LIT_QC_SAMPLE', spec)).toThrow(/appartient à m3/);
    expect(() => m2.m2Rule('M2_RETENTION_25Y', spec)).toThrow(/retention_class/);
    expect(() => m2.m2Rule('M2_HC_FOREIGN_ACTION_72H', spec)).toThrow(/forme/);
  });
});
