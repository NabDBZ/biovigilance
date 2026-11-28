import type { DeadlineComputation, DeadlineRuleDef } from '@biovigil/contracts';

/** Règle synthétique de test (préfixe `CORE_TEST_`, absente du registre). */
export function rule(
  computation: DeadlineComputation,
  overrides: Partial<DeadlineRuleDef> = {},
): DeadlineRuleDef {
  return {
    code: 'CORE_TEST_RULE',
    version: 1,
    module: 'm0',
    titleKey: 'deadlines.test.title',
    legalBasis: 'test',
    day0DefinitionKey: 'deadlines.test.day0',
    computation,
    holidayPolicy: 'none',
    evidenceKinds: ['entity_state'],
    ...overrides,
  };
}

/** Flags approuvés à partir d'une liste de clés. */
export function flags(...keys: string[]): (key: string) => boolean {
  const set = new Set(keys);
  return (key) => set.has(key);
}
