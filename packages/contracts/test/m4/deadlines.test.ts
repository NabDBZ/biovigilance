import { describe, expect, it } from 'vitest';
import { RULE_CODE_REGISTRY, deadlineRuleDefSchema } from '../../src/index.js';
import {
  M4_DEADLINE_RULES,
  M4_PENDING_RULES,
  M4RuleRegistryError,
  m4DeadlineRule,
  m4Rule,
} from '../../src/m4/index.js';

describe('règles d’échéance M4 (M4 §6, 04 §2)', () => {
  const active = RULE_CODE_REGISTRY.filter((r) => r.module === 'm4' && r.status === 'active');

  it('déclare les 42 codes actifs du registre (aucune règle en attente depuis 0.2.0)', () => {
    const declared = M4_DEADLINE_RULES.map((r) => r.code);
    expect(new Set(declared).size).toBe(42);
    expect(M4_PENDING_RULES).toEqual([]);
    expect(declared.sort()).toEqual(active.map((r) => r.code).sort());
    expect(active).toHaveLength(42);
  });

  it('chaque règle est valide, de même forme et de même base légale qu’au registre', () => {
    for (const rule of M4_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      const reg = active.find((r) => r.code === rule.code);
      expect(reg?.shape, rule.code).toBe(rule.computation.kind);
      expect(rule.legalBasis).toBe(reg?.legalBasis);
      expect(rule.holidayPolicy).toBe('none');
    }
  });

  it('valeurs prudentes : jours ouvrables avec calendriers, règles en heures avec astreinte', () => {
    expect(m4DeadlineRule('M4_RECALL_CUSTOMER_NOTICE_T2_2BD').computation).toEqual({
      kind: 'business_days',
      days: 2,
    });
    expect(m4DeadlineRule('M4_COMPLAINT_TRIAGE_1BD').holidayCalendars).toEqual(['CA_FED', 'QC']);
    const theft = m4DeadlineRule('M4_RSD_THEFT_POLICE_24H');
    expect(theft.computation).toEqual({ kind: 'hours', hours: 24 });
    expect(theft.reminders?.[0]).toEqual({
      atFraction: 0.5,
      to: [{ owner: true }, { oncall: 'm4.oncall.rsd' }],
    });
    expect(theft.escalation?.[0]?.at).toBe('PT-4H');
    expect(m4DeadlineRule('M4_SHORTAGE_ANTICIPATED_GT6M').computation).toEqual({
      kind: 'offset_before',
      amount: 6,
      unit: 'months',
    });
    expect(m4DeadlineRule('M4_RSD_MONTHLY_REPORT_15D').computation).toEqual({
      kind: 'anchor',
      anchor: 'day_of_next_month',
      day: 15,
    });
  });

  it('M4_RSD_MONTH_END_COUNT (QO-86) : 1er du mois suivant à 08:00 HE (anchor.atLocalTime)', () => {
    expect(m4DeadlineRule('M4_RSD_MONTH_END_COUNT').computation).toEqual({
      kind: 'anchor',
      anchor: 'day_of_next_month',
      day: 1,
      atLocalTime: '08:00',
    });
    expect(() => m4DeadlineRule('M4_UNKNOWN')).toThrow(M4RuleRegistryError);
  });

  it('M4_RECALL_FOLLOWUP_NONRESPONDER : 1re relance à 2 j, relances à jour 0 + 5 et + 10', () => {
    const r = m4DeadlineRule('M4_RECALL_FOLLOWUP_NONRESPONDER');
    expect(r.computation).toEqual({ kind: 'calendar_days', days: 2 });
    expect(r.reminders?.flatMap((x) => ('afterDay0' in x ? [x.afterDay0] : []))).toEqual([
      'P5D',
      'P10D',
    ]);
  });

  it('refuse un code absent, retiré, d’un autre module ou de forme différente', () => {
    const p = { escalation: [] };
    expect(() =>
      m4Rule('M4_UNKNOWN_RULE', { kind: 'hours', hours: 1 }, ['entity_state'], p),
    ).toThrow(/absente/);
    expect(() =>
      m4Rule(
        'M4_HPS_PASSWORD_ROTATION_90D',
        { kind: 'calendar_days', days: 90 },
        ['entity_state'],
        p,
      ),
    ).toThrow(/retired/);
    expect(() =>
      m4Rule(
        'M5_MARKET_NOTIFICATION_30D',
        { kind: 'calendar_days', days: 30 },
        ['entity_state'],
        p,
      ),
    ).toThrow(/m5/);
    expect(() =>
      m4Rule('M4_RECALL_HC_INITIAL_24H', { kind: 'calendar_days', days: 1 }, ['entity_state'], p),
    ).toThrow(/forme/);
  });
});
