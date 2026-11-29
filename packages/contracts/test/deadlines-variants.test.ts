// Variantes déclarées d'une règle d'échéance (demande 2026-11-29-m3-montage-api §2).
import { describe, expect, it } from 'vitest';
import {
  BiovigilError,
  deadlineRuleDefSchema,
  resolveRuleVariant,
  scheduleInputSchema,
} from '../src/index.js';
import { M3_DEADLINE_RULES, m3SearchCycleVariant } from '../src/m3/index.js';

const cycle = M3_DEADLINE_RULES.find((r) => r.code === 'M3_LIT_SEARCH_CYCLE')!;

describe('variantes de règle', () => {
  it('M3_LIT_SEARCH_CYCLE déclare les fréquences 1 à 14 j (7 j = règle par défaut)', () => {
    expect(cycle.computation).toEqual({ kind: 'calendar_days', days: 7 });
    expect(cycle.variants?.map((v) => v.key)).toHaveLength(13);
    expect(resolveRuleVariant(cycle, 'days_10').computation).toEqual({
      kind: 'calendar_days',
      days: 10,
    });
    expect(resolveRuleVariant(cycle).computation).toEqual(cycle.computation);
    expect(m3SearchCycleVariant(7)).toBeUndefined();
    expect(m3SearchCycleVariant(10)).toBe('days_10');
    expect(m3SearchCycleVariant(21)).toBeUndefined();
  });

  it('refuse une variante inconnue (jamais de repli silencieux)', () => {
    expect(() => resolveRuleVariant(cycle, 'days_30')).toThrow(BiovigilError);
  });

  it('une variante garde la forme de calcul et une clé unique', () => {
    const bad = { ...cycle, variants: [{ key: 'h', computation: { kind: 'hours', hours: 2 } }] };
    expect(deadlineRuleDefSchema.safeParse(bad).success).toBe(false);
    const dup = {
      ...cycle,
      variants: [
        { key: 'a', computation: { kind: 'calendar_days', days: 2 } },
        { key: 'a', computation: { kind: 'calendar_days', days: 3 } },
      ],
    };
    expect(deadlineRuleDefSchema.safeParse(dup).success).toBe(false);
  });

  it('ScheduleInput accepte `variant`', () => {
    expect(
      scheduleInputSchema.safeParse({
        rule: 'M3_LIT_SEARCH_CYCLE',
        entity: { module: 'm3', type: 'm3_lit_run', id: '019ad300-0000-7000-8000-000000000001' },
        day0: '2027-01-01',
        variant: 'days_10',
      }).success,
    ).toBe(true);
  });
});
