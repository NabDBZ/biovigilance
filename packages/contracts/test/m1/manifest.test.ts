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
import * as m1 from '../../src/m1/index.js';

/** Lint des registres de `@biovigil/tools-contracts` (chargé dynamiquement : hors `rootDir`). */
interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;

describe('manifeste M1 et lint des registres', () => {
  it('le lint des registres est vert sur le manifeste M1 réel', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m1.M1_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([m1.M1_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(m1.M1_EVENTS)).toEqual([]);
  });

  it('le lint détecte une dérive (abonnement non déclaré au registre, règle d’un autre module)', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...m1.M1_MANIFEST,
      subscriptions: [{ consumer: 'm1.bad', event: 'safety.signal.validated' }],
      deadlineRules: [{ ...m1.M1_DEADLINE_RULES[0]!, code: 'M1_UNKNOWN_RULE' }],
    };
    const errors = lint.lintManifest(bad).join('\n');
    expect(errors).toMatch(/SUBSCRIPTION_(UNDECLARED|UNREGISTERED)/);
    expect(errors).toContain('RULE_UNREGISTERED');
  });

  it('déclare toutes les règles actives et datées du registre, sauf l’action M1_HC_DOWNGRADE_STOP', () => {
    const active = RULE_CODE_REGISTRY.filter((r) => r.module === 'm1' && r.status === 'active')
      .map((r) => r.code)
      .filter((c) => !(m1.M1_DEADLINE_ACTION_CODES as readonly string[]).includes(c))
      .sort();
    expect(m1.M1_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(active);
    expect(m1.M1_DEADLINE_RULES).toHaveLength(16);
    for (const rule of m1.M1_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      const reg = RULE_CODE_REGISTRY.find((r) => r.code === rule.code)!;
      expect(rule.legalBasis).toBe(reg.legalBasis);
      expect(rule.computation.kind).toBe(reg.shape);
      expect(rule.holidayPolicy).toBe('none');
    }
  });

  it('valeurs du §6 : 15 jours civils pour Santé Canada, jours ouvrables pour les ACK', () => {
    expect(m1.m1DeadlineRule('M1_HC_SERIOUS_DOMESTIC_ADR_15D')?.computation).toEqual({
      kind: 'calendar_days',
      days: 15,
    });
    expect(m1.m1DeadlineRule('M1_HC_ACK_EXPECTED_2BD')?.computation).toEqual({
      kind: 'business_days',
      days: 2,
    });
    expect(m1.m1DeadlineRule('M1_RSD_ALERT_TO_M4')?.computation).toEqual({
      kind: 'hours',
      hours: 4,
    });
  });

  it('m1Rule refuse un code absent, retiré, d’une autre forme ou d’un autre module', () => {
    const spec = {
      computation: { kind: 'calendar_days', days: 1 } as const,
      evidenceKinds: ['entity_state' as const],
    };
    expect(() => m1.m1Rule('M1_NOT_IN_REGISTRY', spec)).toThrow(m1.M1RuleRegistryError);
    expect(() => m1.m1Rule('M1_HC_CASE_RETENTION_25Y', spec)).toThrow(/retention_class/);
    expect(() => m1.m1Rule('M2_HC_FOREIGN_ACTION_72H', spec)).toThrow(/m2/);
    expect(() =>
      m1.m1Rule('M1_HC_SERIOUS_DOMESTIC_ADR_15D', {
        ...spec,
        computation: { kind: 'hours', hours: 1 },
      }),
    ).toThrow(/forme/);
  });

  it('la conservation de 25 ans est une classe de conservation (INT-10)', () => {
    expect(m1.M1_RETENTION_CLASSES).toHaveLength(1);
    for (const rc of m1.M1_RETENTION_CLASSES)
      expect(retentionClassDefSchema.parse(rc)).toBeTruthy();
    for (const e of m1.M1_ENTITY_TYPES) expect(e.retentionClass).toBe('M1_HC_CASE_RETENTION_25Y');
  });

  it('s’abonne à tous les événements qui désignent M1 au registre (colonnes 3 et 4)', () => {
    const expected = EVENT_REGISTRY.filter((e) =>
      [...e.declaredConsumers, ...e.announcedConsumers].includes('m1'),
    )
      .map((e) => e.name)
      .sort();
    const subscribed = m1.M1_SUBSCRIPTIONS.map((s) => s.event).sort();
    expect(subscribed).toEqual(expected);
    expect(subscribed).toHaveLength(18);
    const consumers = m1.M1_SUBSCRIPTIONS.map((s) => s.consumer);
    expect(new Set(consumers).size).toBe(consumers.length);
    for (const s of m1.M1_SUBSCRIPTIONS) expect(eventSubscriptionDefSchema.parse(s)).toBeTruthy();
  });

  it('permissions bien formées, préfixées m1., rôles connus', () => {
    const codes = m1.M1_PERMISSIONS.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const p of m1.M1_PERMISSIONS) {
      const { conditionalRoles, ...def } = p as m1.M1PermissionDef;
      expect(permissionDefSchema.safeParse(def).success, p.code).toBe(true);
      expect(p.code.startsWith('m1.')).toBe(true);
      for (const r of [...p.defaultRoles, ...(conditionalRoles ?? [])]) {
        expect(ROLE_CODES).toContain(r);
      }
      for (const r of conditionalRoles ?? []) expect(p.defaultRoles).toContain(r);
    }
    // Lecture seule : aucune permission d'écriture pour read_only_auditor ni executive_reader.
    const writes = m1.M1_PERMISSIONS.filter((p) =>
      /\.(submit|edit|import|validate|exclude|code|transition|confirm|approve|nullify|decide|manage|generate|load|activate|create|run|review_sign|propose)$/.test(
        p.code,
      ),
    ).filter((p) => p.code !== 'm1.export.generate');
    for (const p of writes) {
      expect(p.defaultRoles as readonly string[], p.code).not.toContain('read_only_auditor');
      expect(p.defaultRoles as readonly string[], p.code).not.toContain('executive_reader');
    }
    expect(
      m1.M1_PERMISSIONS.find((p) => p.code === 'm1.case.create_from_literature')?.defaultRoles,
    ).toEqual([]);
  });

  it('indicateurs de configuration : clés M0 valides et valeurs prudentes', () => {
    const keys = m1.M1_FEATURE_FLAGS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^m1\.[a-z0-9_]+$/);
    const byName = Object.fromEntries(
      m1.M1_FEATURE_FLAGS.map((f) => [f.specName, f.prudentDefault]),
    );
    expect(byName.HC_CV_FORMAT).toBe('R2');
    expect(byName.TRANSMIT_REPORTER_IDENTITY_TO_HC).toBe(false);
    expect(byName.CV_DB_CASES_AUTO_SUBMIT).toBe(false);
    // Contrats 0.3.0 (QO-16, QO-05) : valeur prudente `true`.
    expect(byName.PARTNER_AWARENESS_STARTS_CLOCK).toBe(true);
    expect(byName.LICENSOR_FOREIGN_PRODUCT_IS_BIOMED).toBe(true);
  });

  it('descripteurs de validité et entrées du triage (REQ-M1-006, REQ-M1-011, REQ-M1-025)', () => {
    const criteria = {
      reporter: { met: true, metAt: '2027-06-09T14:00:00Z' },
      patient: { met: true, metAt: '2027-06-09T14:00:00Z' },
      suspectProduct: { met: true, metAt: '2027-06-09T14:00:00Z' },
      event: { met: true, metAt: '2027-06-09T14:00:00Z' },
    };
    const body = m1.intakeValidityBodySchema.safeParse({
      criteria,
      descriptors: {
        reporter: { qualification: 'physician', hasName: true },
        patient: { ageAtOnset: { value: 54, unit: 'year' }, sex: 'female' },
        suspectProduct: { nameAsReported: 'Produit synthétique' },
        event: { described: true, lltCode: 10019211 },
        patientCount: 1,
      },
    });
    expect(body.success, JSON.stringify(body.error?.issues)).toBe(true);
    // Aucun champ libre identifiant : clé inconnue refusée.
    expect(
      m1.intakeValidityDescriptorsSchema.safeParse({ patient: { initials: 'AB' } }).success,
    ).toBe(false);
    expect(m1.intakeValidityBodySchema.safeParse({ criteria }).success).toBe(true);
    const triage = m1.caseTriageBodySchema.shape;
    expect(triage.lackOfEfficacyUnusual.safeParse(true).success).toBe(true);
    expect(
      triage.foreignExclusion.safeParse({ criterion: 'avis_4_3_a', rationale: 'Motif synthétique' })
        .success,
    ).toBe(true);
    expect(triage.brandUnidentified.safeParse(true).success).toBe(true);
  });
});

describe('routes de l’API M1', () => {
  const routes = m1.M1_ROUTES;
  const permissions = new Set<string>(m1.M1_PERMISSION_CODES);
  const events = new Set<string>(m1.M1_EVENTS.map((e) => e.name));

  it('identifiants d’opération et couples méthode/chemin uniques', () => {
    const ops = routes.map((r) => r.operationId);
    expect(new Set(ops).size).toBe(ops.length);
    const keys = routes.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(routes).toHaveLength(51);
  });

  it('sous /api/v1/m1, permission M1 déclarée, paramètres de chemin déclarés', () => {
    for (const r of routes) {
      expect(r.module).toBe('m1');
      expect(r.path.startsWith('/api/v1/m1/')).toBe(true);
      expect(permissions.has(r.access), `${r.operationId}: ${r.access}`).toBe(true);
      const names = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const declared = Object.keys(r.request?.params?.shape ?? {});
      expect(declared.sort(), r.operationId).toEqual(names.sort());
    }
  });

  it('chaque événement publié par un endpoint est un événement icsr.* déclaré', () => {
    for (const r of routes) for (const e of r.events ?? []) expect(events.has(e), e).toBe(true);
  });

  it('aucune PII dans les paramètres de chemin ou de requête', () => {
    for (const r of routes) {
      for (const s of [r.request?.params, r.request?.query]) {
        if (s) expect(m1.collectPiiPaths(s), r.operationId).toEqual([]);
      }
    }
  });

  it('les routes des comptes de service M2/M3 (DC-M2-03, DC-M3-01, DC-M3-02) existent', () => {
    const find = (m: string, p: string) =>
      routes.find((r) => r.method === m && r.path === `/api/v1/m1${p}`);
    expect(find('get', '/aggregate/cases')?.access).toBe('m1.aggregate.read');
    expect(find('post', '/cases/from-literature')?.access).toBe('m1.case.create_from_literature');
    expect(find('get', '/cases/search')?.access).toBe('m1.literature_case.search');
    expect(m1.collectPiiPaths(find('get', '/aggregate/cases')!.responses[0]!.schema!)).toEqual([]);
  });

  it('génère le document OpenAPI', () => {
    const doc = generateOpenApiDocument(routes, { title: 'BioVigil — API M1', version: '0.2.0' });
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(routes.length);
    const agg = doc.paths['/api/v1/m1/aggregate/cases']?.get as Record<string, unknown> | undefined;
    expect(agg?.['x-biovigil-access']).toBe('m1.aggregate.read');
  });
});
