/**
 * Critère de fin de M0-59 : « lint vert sur les manifestes des 8 modules ». Depuis M0-59b, les
 * manifestes **réels** de M1 à M7 (M2-02, M3-02, M5-02, M7-04) remplacent leurs simulacres ; M0
 * garde un manifeste simulé construit à partir des registres (valeurs numériques des formes de calcul
 * fictives : simulation de structure, pas de valeur réglementaire).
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
import { M1_MANIFEST } from '../../../packages/contracts/src/m1/index.js';
import { M2_MANIFEST } from '../../../packages/contracts/src/m2/index.js';
import { M3_MANIFEST } from '../../../packages/contracts/src/m3/index.js';
import { m4Manifest } from '../../../packages/contracts/src/m4/index.js';
import { M6_CONTRACT_MANIFEST } from '../../../packages/contracts/src/m6/index.js';
import { M5_MANIFEST } from '../../../packages/contracts/src/m5/index.js';
import { M7_MANIFEST } from '../../../packages/contracts/src/m7/index.js';
import * as m1Contracts from '../../../packages/contracts/src/m1/index.js';
import * as m2Contracts from '../../../packages/contracts/src/m2/index.js';
import * as m3Contracts from '../../../packages/contracts/src/m3/index.js';
import * as m4Contracts from '../../../packages/contracts/src/m4/index.js';
import * as m5Contracts from '../../../packages/contracts/src/m5/index.js';
import * as m6Contracts from '../../../packages/contracts/src/m6/index.js';
import * as m7Contracts from '../../../packages/contracts/src/m7/index.js';
import { collectEventDefs, lintEventDefs, lintManifest, lintManifests } from '../src/lint.js';

/** Manifestes réels des modules dont les contrats sont publiés. */
const REAL_MANIFESTS: Partial<Record<ModuleCode, BiovigilModuleManifest>> = {
  m1: M1_MANIFEST,
  m2: M2_MANIFEST,
  m3: M3_MANIFEST,
  m4: m4Manifest,
  m6: M6_CONTRACT_MANIFEST,
  m5: M5_MANIFEST,
  m7: M7_MANIFEST,
};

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

describe('manifestes des 8 modules (réels pour les 7 modules métier ; M0 simulé)', () => {
  const manifests = MODULES.map((m) => REAL_MANIFESTS[m] ?? simulatedManifest(m));

  it('le lint est vert', () => {
    expect(lintManifests(manifests)).toEqual([]);
    expect(manifests.reduce((n, m) => n + m.events.length, 0)).toBe(230);
  });

  it('les manifestes réels déclarent toutes leurs règles datées et leurs événements', () => {
    // Règles actives non représentables, en attente d'une demande de contrat (M5-02, M7-04).
    const pending = new Set(
      [...m5Contracts.M5_PENDING_RULES, ...m7Contracts.M7_PENDING_RULES].map((p) => p.code),
    );
    for (const [module, man] of Object.entries(REAL_MANIFESTS)) {
      const dated = RULE_CODE_REGISTRY.filter(
        (r) => r.module === module && r.status === 'active' && !r.isPattern && !pending.has(r.code),
      ).map((r) => r.code);
      expect(man.deadlineRules.map((r) => r.code).sort(), module).toEqual(dated.sort());
      const published = EVENT_REGISTRY.filter((e) => e.emitter === module).map((e) => e.name);
      expect(man.events.map((e) => e.name).sort(), module).toEqual(published.sort());
      expect(lintManifest(man), module).toEqual([]);
    }
    expect(M1_MANIFEST.featureFlags).toHaveLength(15);
  });

  it('les événements des sous-chemins m1 à m7 sont conformes', () => {
    const defs = [
      m1Contracts,
      m2Contracts,
      m3Contracts,
      m4Contracts,
      m5Contracts,
      m6Contracts,
      m7Contracts,
    ].flatMap((ns) => collectEventDefs(ns as unknown as Record<string, unknown>));
    expect(new Set(defs.map((d) => d.name)).size).toBe(28 + 29 + 9 + 40 + 35 + 25 + 26);
    expect(lintEventDefs(defs)).toEqual([]);
  });

  it('refuse un événement retiré, publié ou consommé', () => {
    const m1 = simulatedManifest('m1');
    m1.events.push(fakeEvent('icsr.config.flag_changed', 'm1'));
    const m7 = simulatedManifest('m7');
    m7.subscriptions = [{ consumer: 'm7.x', event: 'icsr.config.flag_changed' }];
    const errors = [...lintManifest(m1), ...lintManifest(m7)].join('\n');
    expect(errors).toContain('[EVENT_RETIRED] icsr.config.flag_changed');
    expect(errors).toContain('[SUBSCRIPTION_RETIRED] m7 : icsr.config.flag_changed');
  });

  it('refuse un flag hors du module ou sans valeur prudente', () => {
    const m2 = simulatedManifest('m2');
    m2.featureFlags = [
      { key: 'm1.x', prudentDefault: true, descriptionKey: 'k', approverRole: 'pv_head' },
      {
        key: 'm2.y',
        prudentDefault: undefined as unknown as boolean,
        descriptionKey: 'k',
        approverRole: 'pv_head',
      },
    ];
    const errors = lintManifest(m2).join('\n');
    expect(errors).toContain('[FEATURE_FLAG] m2 : m1.x');
    expect(errors).toContain('[FEATURE_FLAG] m2 : m2.y : champs invalides (prudentDefault)');
  });

  it('refuse de déclarer une action (pas de calcul) comme règle datée', () => {
    const m1 = simulatedManifest('m1');
    m1.deadlineRules = [fakeRule('M1_HC_DOWNGRADE_STOP', 'm1', 'calendar_days')];
    expect(lintManifest(m1).join('\n')).toContain('[RULE_STATUS] m1 : M1_HC_DOWNGRADE_STOP');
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
