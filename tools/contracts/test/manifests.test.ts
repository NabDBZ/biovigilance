/**
 * Critère de fin de M0-59 : « lint vert sur les manifestes simulés des 8 modules ».
 * Les manifestes sont construits à partir des registres ; les valeurs numériques des formes de
 * calcul sont fictives (simulation de structure, pas de valeur réglementaire).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type {
  BiovigilModuleManifest,
  DeadlineComputation,
  DeadlineComputationKind,
  DeadlineRuleDef,
  EventDef,
  ModuleCode,
} from '../../../packages/contracts/src/index.js';
import {
  EVENT_REGISTRY,
  RULE_CODE_REGISTRY,
} from '../../../packages/contracts/src/registry/index.js';
import { CORE_EVENTS } from '../../../packages/contracts/src/events/index.js';
import * as contracts from '../../../packages/contracts/src/index.js';
import { collectEventDefs, lintEventDefs, lintManifest, lintManifests } from '../src/lint.js';

const MODULES: ModuleCode[] = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];

function fakeComputation(kind: DeadlineComputationKind): DeadlineComputation {
  switch (kind) {
    case 'hours':
      return { kind, hours: 1 };
    case 'calendar_days':
    case 'business_days':
      return { kind, days: 1 };
    case 'months':
      return { kind, months: 1 };
    case 'offset_before':
      return { kind, amount: 1, unit: 'calendar_days' };
    case 'anchor':
      return { kind, anchor: 'day_of_next_month', day: 1 };
    case 'explicit':
      return { kind };
  }
}

function fakeEvent(name: string, owner: ModuleCode): EventDef {
  return { name, schemaVersion: 1, owner, payload: z.object({}).strict() };
}

function fakeRule(
  code: string,
  module: ModuleCode,
  kind: DeadlineComputationKind,
): DeadlineRuleDef {
  return {
    code,
    version: 1,
    module,
    titleKey: `${module}.deadlines.sim`,
    legalBasis: 'simulation',
    day0DefinitionKey: `${module}.deadlines.sim_day0`,
    computation: fakeComputation(kind),
    holidayPolicy: 'none',
    evidenceKinds: ['entity_state'],
  };
}

function simulatedManifest(module: ModuleCode): BiovigilModuleManifest {
  return {
    module,
    contractsVersion: '^0.1.0',
    permissions: [],
    entityTypes: [],
    // M0 déclare ses vrais schémas (M0-05) ; les autres modules, des schémas simulés.
    events:
      module === 'm0'
        ? [...CORE_EVENTS]
        : EVENT_REGISTRY.filter((e) => e.emitter === module).map((e) => fakeEvent(e.name, module)),
    deadlineRules: RULE_CODE_REGISTRY.filter(
      (r) => r.module === module && r.status === 'active' && !r.isPattern && r.shape !== null,
    ).map((r) => fakeRule(r.code, module, r.shape!)),
    subscriptions: EVENT_REGISTRY.filter((e) =>
      [...e.declaredConsumers, ...e.announcedConsumers].includes(module),
    ).map((e, i) => ({ consumer: `${module}.sim_${i}`, event: e.name })),
  };
}

describe('manifestes simulés des 8 modules', () => {
  const manifests = MODULES.map(simulatedManifest);

  it('le lint est vert', () => {
    expect(lintManifests(manifests)).toEqual([]);
    expect(manifests.reduce((n, m) => n + m.events.length, 0)).toBe(231);
  });

  it('refuse un événement publié hors du préfixe du module', () => {
    const m4 = simulatedManifest('m4');
    m4.events.push(fakeEvent('icsr.case.created', 'm4'));
    const errors = lintManifest(m4).join('\n');
    expect(errors).toContain('EVENT_PREFIX_OWNER');
    expect(errors).toContain('EVENT_EMITTER');
  });

  it('les événements déclarés dans les contrats sont conformes (contrôle 2)', () => {
    const defs = collectEventDefs(contracts as unknown as Record<string, unknown>);
    expect(defs.length).toBeGreaterThanOrEqual(38);
    expect(lintEventDefs(defs)).toEqual([]);
  });

  it('refuse une charge utile avec PII ou non stricte', () => {
    const m1 = simulatedManifest('m1');
    m1.events = [
      {
        name: 'icsr.case.created',
        schemaVersion: 1,
        owner: 'm1',
        payload: z.object({ caseId: z.string(), patient_name: z.string() }).strict(),
      },
      {
        name: 'icsr.case.updated',
        schemaVersion: 1,
        owner: 'm1',
        payload: z.object({ caseId: z.string() }),
      },
    ];
    const errors = lintManifest(m1).join('\n');
    expect(errors).toContain('[EVENT_PAYLOAD_FORBIDDEN_FIELD] icsr.case.created : $.patient_name');
    expect(errors).toContain('[EVENT_PAYLOAD_NON_STRICT_OBJECT] icsr.case.updated');
  });

  it('refuse un événement absent du registre', () => {
    const m2 = simulatedManifest('m2');
    m2.events.push(fakeEvent('safety.report.exploded', 'm2'));
    expect(lintManifest(m2).join('\n')).toContain('EVENT_UNREGISTERED');
  });

  it('refuse une règle mal préfixée, étrangère, retirée, de conservation ou de forme différente', () => {
    const m4 = simulatedManifest('m4');
    m4.deadlineRules = [
      fakeRule('M2_HC_FOREIGN_ACTION_72H', 'm4', 'hours'),
      fakeRule('M4_HPS_PASSWORD_ROTATION_90D', 'm4', 'calendar_days'),
      fakeRule('M4_RECALL_HC_INITIAL_24H', 'm4', 'calendar_days'),
      fakeRule('M4_UNKNOWN_RULE', 'm4', 'hours'),
    ];
    const m1 = simulatedManifest('m1');
    m1.deadlineRules = [fakeRule('M1_HC_CASE_RETENTION_25Y', 'm1', 'calendar_days')];
    const errors = [...lintManifest(m4), ...lintManifest(m1)].join('\n');
    expect(errors).toContain('[RULE_PREFIX] m4 : M2_HC_FOREIGN_ACTION_72H');
    expect(errors).toContain('[RULE_OWNER] m4 : M2_HC_FOREIGN_ACTION_72H');
    expect(errors).toContain('[RULE_STATUS] m4 : M4_HPS_PASSWORD_ROTATION_90D');
    expect(errors).toContain('[RULE_SHAPE] m4 : M4_RECALL_HC_INITIAL_24H');
    expect(errors).toContain('[RULE_UNREGISTERED] m4 : M4_UNKNOWN_RULE');
    expect(errors).toContain('[RULE_STATUS] m1 : M1_HC_CASE_RETENTION_25Y');
  });

  it('refuse un abonnement non déclaré au registre ou à un événement inconnu', () => {
    const m3 = simulatedManifest('m3');
    m3.subscriptions = [
      { consumer: 'm3.x', event: 'supply.recall.decided' },
      { consumer: 'm3.y', event: 'icsr.case.teleported' },
      { consumer: 'm4.z', event: 'icsr.case.created' },
    ];
    const errors = lintManifest(m3).join('\n');
    expect(errors).toContain('SUBSCRIPTION_UNDECLARED');
    expect(errors).toContain('SUBSCRIPTION_UNREGISTERED');
    expect(errors).toContain('SUBSCRIPTION_CONSUMER');
  });

  it('refuse deux émetteurs pour un même événement', () => {
    const m1 = simulatedManifest('m1');
    const m2 = simulatedManifest('m2');
    m2.events.push(fakeEvent('icsr.case.created', 'm1'));
    expect(lintManifests([m1, m2]).join('\n')).toContain('EVENT_MULTI_EMITTER');
  });
});
