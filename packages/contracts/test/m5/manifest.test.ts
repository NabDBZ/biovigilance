/** Manifeste M5 : lint des registres réel, événements, abonnements, règles, routes, PII. */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  EVENT_REGISTRY,
  ROLE_CODES,
  RULE_CODE_REGISTRY,
  collectPiiPaths,
  deadlineRuleDefSchema,
  inspectEventPayloadSchema,
  parseEventEnvelope,
  permissionDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import * as m5 from '../../src/m5/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;
const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('manifeste M5 et lint des registres', () => {
  it('le lint des registres est vert sur le manifeste M5 réel', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m5.M5_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([m5.M5_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(m5.M5_EVENTS)).toEqual([]);
  });

  it('le lint détecte un événement publié hors des préfixes de M5', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...m5.M5_MANIFEST,
      events: [
        ...m5.M5_MANIFEST.events,
        { ...m5.regwatchAlertRaised, name: 'supply.alert.raised' },
      ],
    };
    expect(lint.lintManifest(bad).join('\n')).toContain('EVENT_PREFIX_OWNER');
  });

  it('publie les 35 événements `homologation.*` et `regwatch.*` ; charges utiles sans PII', () => {
    const published = EVENT_REGISTRY.filter((e) => e.emitter === 'm5').map((e) => e.name);
    expect(m5.M5_EVENTS.map((e) => e.name).sort()).toEqual(published.sort());
    expect(m5.HOMOLOGATION_EVENTS).toHaveLength(20);
    expect(m5.REGWATCH_EVENTS).toHaveLength(15);
    for (const def of m5.M5_EVENTS)
      expect(inspectEventPayloadSchema(def.payload), def.name).toEqual([]);
    const env = parseEventEnvelope(m5.homologationAuthorizationIssued, {
      id: ID,
      name: 'homologation.authorization.issued',
      schemaVersion: 1,
      occurredAt: '2027-05-01T12:00:00.000Z',
      correlationId: 'c',
      payload: {
        authorizationId: ID,
        subtype: 'din_application_div1',
        number: '02500000',
        issuedAt: '2027-05-01T12:00:00.000Z',
      },
    });
    expect(env.payload.number).toBe('02500000');
  });

  it('s’abonne aux 28 événements qui désignent M5 (colonnes 3 et 4)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m5') || e.announcedConsumers.includes('m5'),
    )
      .map((e) => e.name)
      .sort();
    expect(m5.M5_SUBSCRIPTIONS.map((s) => s.event).sort()).toEqual(expected);
    expect(m5.M5_SUBSCRIPTIONS).toHaveLength(28);
  });

  it('REQ-M5-013 REQ-M5-015 règles : toutes les règles datées, sauf le gabarit et la règle en attente', () => {
    const pending = m5.M5_PENDING_RULES.map((p) => p.code);
    const dated = RULE_CODE_REGISTRY.filter(
      (r) => r.module === 'm5' && r.status === 'active' && !r.isPattern,
    )
      .map((r) => r.code)
      .filter((c) => !pending.includes(c))
      .sort();
    expect(m5.M5_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(dated);
    expect(m5.M5_DEADLINE_RULES).toHaveLength(21);
    expect(pending).toEqual(['M5_RSD_IMPORT_PERMIT_EXPIRY']);
    for (const rule of m5.M5_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      expect(rule.legalBasis).toBe(
        RULE_CODE_REGISTRY.find((r) => r.code === rule.code)!.legalBasis,
      );
    }
    const c = (code: string) => m5.m5DeadlineRule(code)?.computation;
    expect(c('M5_RSD_RENEWAL_PREP')).toEqual({
      kind: 'offset_before',
      amount: 120,
      unit: 'calendar_days',
    });
    expect(c('M5_DEL_ANNUAL_REVIEW')).toEqual({
      kind: 'anchor',
      anchor: 'fixed_annual',
      day: 31,
      month: 3,
    });
    expect(c('M5_ANNUAL_DRUG_NOTIFICATION')).toMatchObject({ day: 15, month: 8 });
    expect(c('M5_RAMQ_STATS_H1')).toMatchObject({ day: 1, month: 9 });
    expect(c('M5_RAMQ_STATS_H2')).toMatchObject({ day: 1, month: 3 });
    expect(c('M5_DEL_DEFICIENCY_RESPONSE')).toEqual({ kind: 'business_days', days: 30 });
    expect(m5.m5DeadlineRule('M5_DEL_DEFICIENCY_RESPONSE')?.holidayCalendars).toEqual([
      'CA_FED',
      'QC',
    ]);
    // Variantes : valeur la plus courte déclarée (prudente).
    for (const v of m5.M5_RULE_VARIANTS) {
      expect(c(v.rule)).toEqual({
        kind: 'calendar_days',
        days: Math.min(...Object.values(v.values)),
      });
    }
    expect(m5.m5DeadlineRule('M5_NOPE')).toBeUndefined();
  });

  it('REQ-M5-003 horloge de norme : gabarit `M5_HC_CLOCK_<code>`, informative, sans escalade', () => {
    const r = m5.m5HcClockRule('HC_ADMIN_45', 45);
    expect(r.code).toBe('M5_HC_CLOCK_HC_ADMIN_45');
    expect(r.computation).toEqual({ kind: 'calendar_days', days: 45 });
    expect(r.escalation).toBeUndefined();
    expect(() => m5.m5HcClockRule('bad code', 10)).toThrow(m5.M5RuleRegistryError);
  });

  it('m5Rule refuse un code absent, d’un autre module ou d’une autre forme', () => {
    const spec = {
      computation: { kind: 'calendar_days', days: 1 } as const,
      evidenceKinds: ['entity_state' as const],
    };
    expect(() => m5.m5Rule('M5_NOPE', spec)).toThrow(/absente/);
    expect(() => m5.m5Rule('M4_RECALL_HC_INITIAL_24H', spec)).toThrow(/appartient à m4/);
    expect(() => m5.m5Rule('M5_RSD_RENEWAL_PREP', spec)).toThrow(/forme/);
  });

  it('permissions valides ; routes ; PII limitée aux contacts des concédants', () => {
    for (const p of m5.M5_PERMISSIONS) {
      const { code, labelKey, defaultRoles } = p;
      expect(permissionDefSchema.safeParse({ code, labelKey, defaultRoles }).success, code).toBe(
        true,
      );
      for (const r of defaultRoles) expect(ROLE_CODES).toContain(r);
    }
    expect(m5.M5_PERMISSIONS).toHaveLength(32);
    // CR-M5-03 : executive_reader en lecture seulement.
    const exec = m5.M5_PERMISSIONS.filter((p) =>
      (p.defaultRoles as string[]).includes('executive_reader'),
    );
    expect(exec.every((p) => p.code.endsWith('.read'))).toBe(true);
    const codes = new Set(m5.M5_PERMISSION_CODES);
    const pii = new Set<string>();
    for (const r of m5.M5_ROUTES) {
      expect(r.path.startsWith('/api/v1/m5/')).toBe(true);
      expect(codes.has(r.access), r.operationId).toBe(true);
      const schemas = [r.request?.body, r.request?.query, ...r.responses.map((x) => x.schema)];
      for (const s of schemas.filter((x): x is z.ZodTypeAny => x !== undefined)) {
        collectPiiPaths(s).forEach((p) => pii.add(p));
      }
    }
    expect([...pii].every((p) => /contacts\[\]\.(fullName|email|phone)$/.test(p))).toBe(true);
    expect(pii.size).toBeGreaterThan(0);
    expect(collectPiiPaths(m5.m5DashboardSchema)).toEqual([]);
    expect(collectPiiPaths(m5.m5KpiResponseSchema)).toEqual([]);
    expect(m5.M5_ROUTES).toHaveLength(55);
    const doc = generateOpenApiDocument(m5.M5_ROUTES, {
      title: 'BioVigil — API M5',
      version: '0.2.0',
    });
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(m5.M5_ROUTES.length);
    expect(m5.M5_MANIFEST.featureFlags).toHaveLength(5);
  });
});

describe('DTO M5', () => {
  it('REQ-M5-028 délivrance : numéro saisi deux fois et lettre jointe', () => {
    const base = { event: 'issue', number: '02500000', documentId: ID };
    expect(m5.m5AuthorizationTransitionBodySchema.safeParse(base).success).toBe(false);
    expect(
      m5.m5AuthorizationTransitionBodySchema.safeParse({ ...base, numberConfirmation: '02500001' })
        .success,
    ).toBe(false);
    expect(
      m5.m5AuthorizationTransitionBodySchema.safeParse({ ...base, numberConfirmation: '02500000' })
        .success,
    ).toBe(true);
  });

  it('concédant : document obligatoire pour `agreement_signed` ; motif pour `abandoned`', () => {
    expect(m5.m5LicensorDealPatchBodySchema.safeParse({ stage: 'agreement_signed' }).success).toBe(
      false,
    );
    expect(
      m5.m5LicensorDealPatchBodySchema.safeParse({ stage: 'agreement_signed', stageDocumentId: ID })
        .success,
    ).toBe(true);
    expect(m5.m5LicensorDealPatchBodySchema.safeParse({ stage: 'abandoned' }).success).toBe(false);
  });

  it('alerte écartée : motif obligatoire', () => {
    expect(m5.m5AlertTriageBodySchema.safeParse({ decision: 'dismissed' }).success).toBe(false);
    expect(m5.m5AlertTriageBodySchema.safeParse({ decision: 'watch' }).success).toBe(true);
  });
});
