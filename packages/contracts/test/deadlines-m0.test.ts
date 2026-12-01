/** Règles d'échéance de M0 (§6.2) : conformes au registre 04 §2 et au schéma du contrat. */
import { describe, expect, it } from 'vitest';
import { CORE_DEADLINE_RULES, m0Rule } from '../src/deadlines/m0.js';
import { deadlineRuleDefSchema } from '../src/deadlines.js';
import { RULE_CODE_REGISTRY } from '../src/registry/index.js';

describe('règles CORE_ (M0 §6.2)', () => {
  it('déclare exactement les 6 règles datées actives de M0 au registre', () => {
    const active = RULE_CODE_REGISTRY.filter((r) => r.module === 'm0' && r.status === 'active')
      .map((r) => r.code)
      .sort();
    expect(CORE_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(active);
    expect(CORE_DEADLINE_RULES).toHaveLength(6);
  });

  it('chaque règle est valide, préfixée CORE_, sans report de jour férié', () => {
    for (const r of CORE_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(r).success).toBe(true);
      expect(r.code.startsWith('CORE_')).toBe(true);
      expect(r.module).toBe('m0');
      expect(r.holidayPolicy).toBe('none');
    }
  });

  it('refuse une règle retirée, inconnue ou de forme divergente', () => {
    expect(() =>
      m0Rule('CORE_ACCESS_REVIEW', {
        computation: { kind: 'calendar_days', days: 90 },
        evidenceKinds: ['entity_state'],
      }),
    ).toThrow();
    expect(() =>
      m0Rule('CORE_IMPORT_REVIEW', {
        computation: { kind: 'hours', hours: 4 },
        evidenceKinds: ['entity_state'],
      }),
    ).toThrow();
    expect(() =>
      m0Rule('CORE_NOT_IN_REGISTRY', {
        computation: { kind: 'hours', hours: 4 },
        evidenceKinds: ['entity_state'],
      }),
    ).toThrow();
  });
});
