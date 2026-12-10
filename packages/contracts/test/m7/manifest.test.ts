/** Manifeste M7 : lint des registres réel, 6 préfixes, abonnements, règles, barrières, PII. */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  EVENT_PREFIXES,
  EVENT_REGISTRY,
  ROLE_CODES,
  RULE_CODE_REGISTRY,
  collectPiiPaths,
  deadlineRuleDefSchema,
  inspectEventPayloadSchema,
  permissionDefSchema,
  retentionClassDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import * as m7 from '../../src/m7/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;
const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('manifeste M7 et lint des registres', () => {
  it('le lint des registres est vert sur le manifeste M7 réel', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m7.M7_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([m7.M7_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(m7.M7_EVENTS)).toEqual([]);
  });

  it('le lint refuse de déclarer une barrière comme règle datée', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...m7.M7_MANIFEST,
      deadlineRules: [{ ...m7.M7_DEADLINE_RULES[0]!, code: 'M7_RELEASE_GATE' }],
    };
    expect(lint.lintManifest(bad).join('\n')).toContain('[RULE_STATUS] m7 : M7_RELEASE_GATE');
  });

  it('publie les 26 événements des 6 préfixes de M7 ; charges utiles sans PII', () => {
    const published = EVENT_REGISTRY.filter((e) => e.emitter === 'm7').map((e) => e.name);
    expect(m7.M7_EVENTS.map((e) => e.name).sort()).toEqual(published.sort());
    expect(m7.M7_EVENTS).toHaveLength(26);
    const prefixes = EVENT_PREFIXES.filter((p) => p.module === 'm7')
      .map((p) => p.prefix)
      .sort();
    expect([...new Set(m7.M7_EVENTS.map((e) => e.name.split('.')[0]))].sort()).toEqual(prefixes);
    expect(prefixes).toHaveLength(6);
    for (const def of m7.M7_EVENTS)
      expect(inspectEventPayloadSchema(def.payload), def.name).toEqual([]);
    // Incident Loi 25 : identifiant seulement.
    expect(Object.keys(m7.privacyIncidentReported.payload.shape)).toEqual(['incidentId']);
  });

  it('s’abonne à tous les événements qui désignent M7 (colonnes 3 et 4)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m7') || e.announcedConsumers.includes('m7'),
    )
      .map((e) => e.name)
      .sort();
    expect(m7.M7_SUBSCRIPTIONS.map((s) => s.event).sort()).toEqual(expected);
    expect(m7.M7_SUBSCRIPTIONS).toHaveLength(76);
    expect(new Set(m7.M7_SUBSCRIPTIONS.map((s) => s.consumer)).size).toBe(76);
  });

  it('REQ-M7-033 règles : 17 règles datées, barrières, classe de conservation, règle en attente', () => {
    const pending = m7.M7_PENDING_RULES.map((p) => p.code);
    const dated = RULE_CODE_REGISTRY.filter((r) => r.module === 'm7' && r.status === 'active')
      .map((r) => r.code)
      .filter((c) => !pending.includes(c))
      .sort();
    expect(m7.M7_DEADLINE_RULES.map((r) => r.code).sort()).toEqual(dated);
    expect(m7.M7_DEADLINE_RULES).toHaveLength(17);
    expect(pending).toEqual(['M7_NEW_HIRE_TRAINING']);
    for (const rule of m7.M7_DEADLINE_RULES) {
      expect(deadlineRuleDefSchema.safeParse(rule).success, rule.code).toBe(true);
      expect(rule.legalBasis).toBe(
        RULE_CODE_REGISTRY.find((r) => r.code === rule.code)!.legalBasis,
      );
    }
    const barriers = RULE_CODE_REGISTRY.filter((r) => r.module === 'm7' && r.status === 'barrier')
      .map((r) => r.code)
      .sort();
    expect(m7.M7_BARRIERS.map((b) => b.code).sort()).toEqual(barriers);
    expect(m7.M7_RETENTION_CLASSES[0]).toMatchObject({
      code: 'M7_INCIDENT_REGISTER_RETENTION',
      durationYears: 5,
    });
    expect(retentionClassDefSchema.safeParse(m7.M7_RETENTION_CLASSES[0]).success).toBe(true);
    const c = (code: string) => m7.m7DeadlineRule(code)?.computation;
    expect(c('M7_INSPECTOR_REQUEST')).toEqual({ kind: 'hours', hours: 72 });
    expect(c('M7_PRIVACY_INCIDENT_ASSESS')).toEqual({ kind: 'hours', hours: 72 });
    expect(c('M7_EMERGENCY_CHANGE_RETRO')).toEqual({ kind: 'business_days', days: 2 });
    expect(c('M7_PV_AGREEMENT_REVIEW')).toEqual({ kind: 'months', months: 24 });
    expect(c('M7_RESTORE_TEST')).toEqual({ kind: 'calendar_days', days: 90 });
    expect(c('M7_INSPECTION_RESPONSE')).toEqual({ kind: 'explicit' });
    for (const v of m7.M7_RULE_VARIANTS) {
      expect(c(v.rule)).toEqual({ kind: 'calendar_days', days: v.declared });
    }
    expect(m7.m7DeadlineRule('M7_NOPE')).toBeUndefined();
  });

  it('m7Rule refuse un code absent, une barrière, une classe de conservation, une autre forme', () => {
    const spec = {
      computation: { kind: 'calendar_days', days: 1 } as const,
      evidenceKinds: ['entity_state' as const],
    };
    expect(() => m7.m7Rule('M7_NOPE', spec)).toThrow(m7.M7RuleRegistryError);
    expect(() => m7.m7Rule('M7_RELEASE_GATE', spec)).toThrow(/barrier/);
    expect(() => m7.m7Rule('M7_INCIDENT_REGISTER_RETENTION', spec)).toThrow(/retention_class/);
    expect(() => m7.m7Rule('M7_INSPECTOR_REQUEST', spec)).toThrow(/forme/);
    expect(() => m7.m7Rule('M6_MDN_OVERDUE', spec)).toThrow(/appartient à m6/);
  });

  it('permissions valides ; employee (INT-13) ; comptes de service sans rôle humain', () => {
    for (const p of m7.M7_PERMISSIONS) {
      const { code, labelKey, defaultRoles } = p;
      expect(permissionDefSchema.safeParse({ code, labelKey, defaultRoles }).success, code).toBe(
        true,
      );
      for (const r of defaultRoles) expect(ROLE_CODES).toContain(r);
    }
    const roles = (code: string) =>
      m7.M7_PERMISSIONS.find((p) => p.code === code)!.defaultRoles as string[];
    for (const code of [
      'm7.change.create',
      'm7.deviation.open',
      'm7.privacy_incident.report',
      'm7.training.attest',
    ]) {
      expect(roles(code)).toContain('employee');
    }
    expect(roles('m7.ci.sync')).toEqual([]);
    expect(roles('m7.release.gate')).toEqual([]);
    expect(roles('m7.vsr.approve')).toEqual(['qa']);
    expect(roles('m7.quality.close')).toEqual(['qa']);
    expect(m7.M7_PERMISSIONS).toHaveLength(36);
    expect(m7.M7_MANIFEST.featureFlags).toHaveLength(3);
  });

  it('routes, OpenAPI ; PII limitée aux incidents et aux inspecteurs ; tableau GVP sans PII', () => {
    const codes = new Set(m7.M7_PERMISSION_CODES);
    const pii = new Set<string>();
    for (const r of m7.M7_ROUTES) {
      expect(r.path.startsWith('/api/v1/m7/'), r.path).toBe(true);
      expect(codes.has(r.access), r.operationId).toBe(true);
      expect(r.path).not.toContain('unmask');
      const schemas = [r.request?.body, r.request?.query, ...r.responses.map((x) => x.schema)];
      for (const s of schemas.filter((x): x is z.ZodTypeAny => x !== undefined)) {
        collectPiiPaths(s).forEach((p) => pii.add(p));
      }
      if (r.request?.query) expect(collectPiiPaths(r.request.query)).toEqual([]);
    }
    expect(
      [...pii].every((p) =>
        /(infoDescription|circumstances|riskAssessment|measures|inspectors\[\]\.(name|title))$/.test(
          p,
        ),
      ),
    ).toBe(true);
    expect(collectPiiPaths(m7.m7GvpDashboardSchema)).toEqual([]);
    const ops = m7.M7_ROUTES.map((r) => r.operationId);
    expect(new Set(ops).size).toBe(ops.length);
    const doc = generateOpenApiDocument(m7.M7_ROUTES, {
      title: 'BioVigil — API M7',
      version: '0.2.0',
    });
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(m7.M7_ROUTES.length);
    expect(m7.M7_ROUTES).toHaveLength(102); // dont les 3 défis de signature (changements, déviations, CAPA)
  });
});

describe('DTO M7', () => {
  it('REQ-M7-033 session inspecteur : fin après début ; périmètre obligatoire', () => {
    const base = { userId: ID, scopeModules: ['m1'], justification: 'Inspection BPV' };
    expect(
      m7.m7InspectorSessionBodySchema.safeParse({
        ...base,
        startsAt: '2027-05-02T12:00:00.000Z',
        endsAt: '2027-05-01T12:00:00.000Z',
      }).success,
    ).toBe(false);
    expect(
      m7.m7InspectorSessionBodySchema.safeParse({
        ...base,
        startsAt: '2027-05-01T12:00:00.000Z',
        endsAt: '2027-05-02T12:00:00.000Z',
      }).success,
    ).toBe(true);
  });

  it('défis de signature des déviations et des CAPA : décisions fermées, corps strict', () => {
    const dev = m7.m7DeviationSignChallengeBodySchema;
    expect(
      dev.safeParse({ decision: 'capa_required', rootCause: 'Cause synthétique', systemic: true })
        .success,
    ).toBe(true);
    expect(dev.safeParse({ decision: 'approved' }).success).toBe(false);
    expect(dev.safeParse({ decision: 'closed', snapshot: {} }).success).toBe(false);
    expect(m7.m7CapaSignChallengeBodySchema.safeParse({ decision: 'in_progress' }).success).toBe(
      true,
    );
    expect(m7.m7CapaSignChallengeBodySchema.safeParse({ decision: 'implemented' }).success).toBe(
      false,
    );
    const ops = m7.M7_ROUTES.filter((r) => r.path.endsWith('/sign-challenge')).map(
      (r) => r.operationId,
    );
    expect(ops).toEqual([
      'm7CreateChangeSignChallenge',
      'm7CreateDeviationSignChallenge',
      'm7CreateCapaSignChallenge',
    ]);
  });

  it('attestation de formation : signature obligatoire (DC-M7-02, `acknowledged`)', () => {
    expect(m7.m7TrainingCompleteBodySchema.safeParse({ method: 'quiz' }).success).toBe(false);
    expect(
      m7.m7TrainingCompleteBodySchema.safeParse({
        method: 'read_and_understand',
        esign: { challengeId: ID, idToken: 'a.b.c' },
      }).success,
    ).toBe(true);
  });

  it('revue d’exploitation : forme selon la nature (test de restauration avec preuves)', () => {
    expect(
      m7.m7ReviewBodySchema.safeParse({
        kind: 'restore_test',
        backupDate: '2027-01-01',
        scope: 'db',
        rtoMinutes: 30,
        rpoMinutes: 15,
        integrityOk: true,
        evidenceFileIds: [],
      }).success,
    ).toBe(false);
  });
});

describe('codes d’exigence du registre (IA-01 L8)', () => {
  it('REQ-M7-007 accepte REQ-M<n>-NNN et REQ-IA-NNN ; module « ia » au registre', () => {
    expect(m7.reqCodeSchema.safeParse('REQ-M2-001').success).toBe(true);
    expect(m7.reqCodeSchema.safeParse('REQ-IA-017').success).toBe(true);
    expect(m7.reqCodeSchema.safeParse('REQ-IB-001').success).toBe(false);
    expect(m7.reqCodeSchema.safeParse('REQ-M9-001').success).toBe(false);
    expect(
      m7.m7RequirementListQuerySchema.safeParse({ module: 'ia' }).success &&
        m7.m7RequirementListQuerySchema.safeParse({ module: 'm8' }).success,
    ).toBe(true);
  });
});
