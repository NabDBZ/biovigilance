/**
 * Manifeste M2 : lint des registres de `@biovigil/tools-contracts` (le même code que
 * `lint:registry`), chargé dynamiquement (hors `rootDir`).
 */
import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  ROLE_CODES,
  RULE_CODE_REGISTRY,
  deadlineRuleDefSchema,
  eventSubscriptionDefSchema,
  permissionDefSchema,
  retentionClassDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import * as m2 from '../../src/m2/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;

describe('manifeste M2 et lint des registres', () => {
  it('le lint des registres est vert sur le manifeste M2 réel', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m2.M2_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([m2.M2_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(m2.M2_EVENTS)).toEqual([]);
  });

  it('le lint détecte une dérive (abonnement non déclaré, règle d’un autre module)', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...m2.M2_MANIFEST,
      subscriptions: [{ consumer: 'm2.bad', event: 'supply.rsd_incident.detected' }],
      deadlineRules: [{ ...m2.M2_DEADLINE_RULES[0]!, code: 'M2_UNKNOWN_RULE' }],
    };
    const errors = lint.lintManifest(bad).join('\n');
    expect(errors).toContain('SUBSCRIPTION_UNDECLARED');
    expect(errors).toContain('RULE_UNREGISTERED');
  });

  it('publie les 29 événements `safety.*` du registre', () => {
    const published = EVENT_REGISTRY.filter((e) => e.emitter === 'm2').map((e) => e.name);
    expect(m2.M2_MANIFEST.events.map((e) => e.name).sort()).toEqual(published.sort());
    expect(m2.M2_EVENTS).toHaveLength(29);
  });

  it('s’abonne à tout événement qui désigne M2 comme consommateur (colonnes 3 et 4)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m2') || e.announcedConsumers.includes('m2'),
    )
      .map((e) => e.name)
      .sort();
    expect(m2.M2_SUBSCRIPTIONS.map((s) => s.event).sort()).toEqual(expected);
    expect(m2.M2_SUBSCRIPTIONS).toHaveLength(28);
    for (const s of m2.M2_SUBSCRIPTIONS) {
      expect(eventSubscriptionDefSchema.safeParse(s).success, s.consumer).toBe(true);
    }
    expect(new Set(m2.M2_SUBSCRIPTIONS.map((s) => s.consumer)).size).toBe(28);
  });

  it('déclare les 28 règles datées du registre ; la conservation est une classe (INT-10)', () => {
    const dated = RULE_CODE_REGISTRY.filter((r) => r.module === 'm2' && r.status === 'active')
      .map((r) => r.code)
      .sort();
    expect(m2.M2_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(dated);
    expect(m2.M2_DEADLINE_RULES).toHaveLength(28);
    for (const rule of m2.M2_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      const reg = RULE_CODE_REGISTRY.find((r) => r.code === rule.code)!;
      expect(rule.legalBasis).toBe(reg.legalBasis);
      expect(rule.computation.kind).toBe(reg.shape);
    }
    expect(m2.M2_RETENTION_CLASSES.map((c) => c.code)).toEqual(['M2_RETENTION_25Y']);
    expect(retentionClassDefSchema.safeParse(m2.M2_RETENTION_CLASSES[0]).success).toBe(true);
  });

  it('permissions valides, préfixées `m2.`, rôles connus ; flags avec valeur prudente', () => {
    expect(m2.M2_PERMISSIONS).toHaveLength(44);
    for (const p of m2.M2_PERMISSIONS) {
      const { code, labelKey, defaultRoles } = p;
      expect(permissionDefSchema.safeParse({ code, labelKey, defaultRoles }).success, code).toBe(
        true,
      );
      for (const r of defaultRoles) expect(ROLE_CODES).toContain(r);
      expect(p.defaultRoles).not.toContain('employee');
    }
    const roles = (code: string) => m2.M2_PERMISSIONS.find((p) => p.code === code)!.defaultRoles;
    expect(roles('m2.report.approve')).toEqual(['pv_head']);
    expect(roles('m2.signal.validate')).toEqual(['pv_head', 'medical_reviewer']);
    // admin_system : aucune écriture réglementée (paramétrage technique conditionnel seulement)
    const adminWrites = m2.M2_PERMISSIONS.filter(
      (p) => (p.defaultRoles as string[]).includes('admin_system') && !p.code.endsWith('.read'),
    );
    expect(adminWrites.map((p) => p.code)).toEqual(['m2.foreign_authority.manage']);
    expect(
      m2.M2_FEATURE_FLAGS.find((f) => f.key === 'm2.hprc.use_business_days')?.prudentDefault,
    ).toBe(false);
    // 9 flags de M2 + 1 indicateur et 18 paramètres `m2.ai.*` (IA-01, dont la liste QA de L7 et
    // les 9 paramètres du fournisseur auto-hébergé).
    expect(m2.M2_MANIFEST.featureFlags).toHaveLength(28);
  });

  it('routes : chemins sous /api/v1/m2, permissions du catalogue, opérations uniques, OpenAPI', () => {
    const codes = new Set(m2.M2_PERMISSION_CODES);
    const ops = new Set<string>();
    for (const r of m2.M2_ROUTES) {
      expect(r.path.startsWith('/api/v1/m2/'), r.path).toBe(true);
      expect(
        (codes as Set<string>).has(r.access) || r.access === 'service_account',
        r.operationId,
      ).toBe(true);
      expect(ops.has(r.operationId), r.operationId).toBe(false);
      ops.add(r.operationId);
      for (const ev of r.events ?? []) {
        expect(
          m2.M2_EVENTS.some((e) => e.name === ev),
          ev,
        ).toBe(true);
      }
    }
    expect(m2.M2_ROUTES).toHaveLength(91);
    const doc = generateOpenApiDocument(m2.M2_ROUTES, {
      title: 'BioVigil — API M2',
      version: '0.2.0',
    });
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(m2.M2_ROUTES.length);
  });

  it('référence le contrat M1 de l’API agrégée (DC-M2-03), sans le recopier', () => {
    expect(m2.M2_M1_AGGREGATE_ROUTE.access).toBe('m1.aggregate.read');
    expect(m2.M2_M1_AGGREGATE_ROUTE.request?.query).toBe(m2.m2M1AggregateContract.query);
    expect(m2.M2_CONSUMED_APIS[0]).toMatchObject({ decision: 'DC-M2-03' });
  });
});
