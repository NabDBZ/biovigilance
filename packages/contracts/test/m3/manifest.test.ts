/** Manifeste M3 : lint des registres réel, abonnements, règles, routes, PII. */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  EVENT_REGISTRY,
  ROLE_CODES,
  RULE_CODE_REGISTRY,
  collectPiiPaths,
  deadlineRuleDefSchema,
  inspectEventPayloadSchema,
  permissionDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import * as m3 from '../../src/m3/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;

describe('manifeste M3 et lint des registres', () => {
  it('le lint des registres est vert sur le manifeste M3 réel', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m3.M3_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([m3.M3_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(m3.M3_EVENTS)).toEqual([]);
  });

  it('le lint détecte un abonnement non déclaré et une règle retirée', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...m3.M3_MANIFEST,
      subscriptions: [{ consumer: 'm3.bad', event: 'supply.recall.decided' }],
      deadlineRules: [{ ...m3.M3_DEADLINE_RULES[0]!, code: 'M3_LIT_RETENTION_25Y' }],
    };
    const errors = lint.lintManifest(bad).join('\n');
    expect(errors).toContain('SUBSCRIPTION_UNDECLARED');
    expect(errors).toContain('RULE_STATUS');
  });

  it('publie les 9 événements `literature.*` ; charges utiles strictes sans PII', () => {
    const published = EVENT_REGISTRY.filter((e) => e.emitter === 'm3').map((e) => e.name);
    expect(m3.M3_EVENTS.map((e) => e.name).sort()).toEqual(published.sort());
    expect(m3.M3_EVENTS).toHaveLength(9);
    for (const def of m3.M3_EVENTS) expect(inspectEventPayloadSchema(def.payload)).toEqual([]);
  });

  it('s’abonne aux 9 événements qui désignent M3 (colonnes 3 et 4)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m3') || e.announcedConsumers.includes('m3'),
    )
      .map((e) => e.name)
      .sort();
    expect(m3.M3_SUBSCRIPTIONS.map((s) => s.event).sort()).toEqual(expected);
    expect(m3.M3_SUBSCRIPTIONS).toHaveLength(9);
  });

  it('REQ-M3-001 déclare les 10 règles datées du registre (jours civils, base légale du registre)', () => {
    const dated = RULE_CODE_REGISTRY.filter((r) => r.module === 'm3' && r.status === 'active')
      .map((r) => r.code)
      .sort();
    expect(m3.M3_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(dated);
    expect(m3.M3_DEADLINE_RULES).toHaveLength(10);
    for (const rule of m3.M3_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      expect(rule.legalBasis).toBe(
        RULE_CODE_REGISTRY.find((r) => r.code === rule.code)!.legalBasis,
      );
    }
    expect(m3.m3DeadlineRule('M3_LIT_SEARCH_CYCLE')?.computation).toEqual({
      kind: 'calendar_days',
      days: 7,
    });
    expect(m3.m3DeadlineRule('M3_LIT_CASE_HANDOFF')?.computation).toEqual({
      kind: 'calendar_days',
      days: 2,
    });
    expect(m3.m3DeadlineRule('M3_NOPE')).toBeUndefined();
    // Les règles M1 citées ne sont pas déclarées par M3.
    for (const c of m3.M3_REFERENCED_M1_RULES) expect(m3.m3DeadlineRule(c)).toBeUndefined();
    expect(m3.M3_RETENTION_CLASSES[0]?.code).toBe('M3_LIT_RETENTION_25Y');
  });

  it('m3Rule refuse un code absent, d’un autre module ou non actif', () => {
    const spec = { days: 1, evidenceKinds: ['entity_state' as const] };
    expect(() => m3.m3Rule('M3_NOPE', spec)).toThrow(m3.M3RuleRegistryError);
    expect(() => m3.m3Rule('M2_SIGNAL_VALIDATION', spec)).toThrow(/appartient à m2/);
    expect(() => m3.m3Rule('M3_LIT_RETENTION_25Y', spec)).toThrow(/retention_class/);
  });

  it('permissions valides ; routes, OpenAPI et PII (seul le contact de l’auteur)', () => {
    for (const p of m3.M3_PERMISSIONS) {
      const { code, labelKey, defaultRoles } = p;
      expect(permissionDefSchema.safeParse({ code, labelKey, defaultRoles }).success, code).toBe(
        true,
      );
      for (const r of defaultRoles) expect(ROLE_CODES).toContain(r);
    }
    expect(m3.M3_PERMISSIONS).toHaveLength(26);
    const codes = new Set(m3.M3_PERMISSION_CODES);
    const piiPaths = new Set<string>();
    for (const r of m3.M3_ROUTES) {
      expect(r.path.startsWith('/api/v1/m3/')).toBe(true);
      expect(codes.has(r.access), r.operationId).toBe(true);
      const schemas = [r.request?.body, r.request?.query, ...r.responses.map((x) => x.schema)];
      for (const s of schemas.filter((x): x is z.ZodTypeAny => x !== undefined)) {
        collectPiiPaths(s).forEach((p) => piiPaths.add(`${r.operationId} ${p}`));
      }
      // Aucune PII dans une chaîne de requête.
      if (r.request?.query) expect(collectPiiPaths(r.request.query)).toEqual([]);
    }
    expect([...piiPaths].every((p) => p.endsWith('correspondingAuthorContact'))).toBe(true);
    expect(piiPaths.has('m3GetArticle $.correspondingAuthorContact')).toBe(true);
    // API agrégée pour M2 : aucune PII.
    expect(collectPiiPaths(m3.m3PeriodSummarySchema)).toEqual([]);
    expect(m3.M3_ROUTES).toHaveLength(37);
    const doc = generateOpenApiDocument(m3.M3_ROUTES, {
      title: 'BioVigil — API M3',
      version: '0.2.0',
    });
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(m3.M3_ROUTES.length);
    expect(m3.M3_MANIFEST.featureFlags).toHaveLength(7);
  });

  it('référence les contrats M1 consommés (DC-M3-01, DC-M3-02)', () => {
    expect(m3.M3_M1_FROM_LITERATURE_ROUTE.access).toBe('m1.case.create_from_literature');
    expect(m3.M3_M1_CASE_SEARCH_ROUTE.access).toBe('m1.literature_case.search');
    expect(m3.M3_M1_FROM_LITERATURE_ROUTE.request?.body).toBe(
      m3.m3ConsumedContracts.fromLiterature.body,
    );
  });
});
