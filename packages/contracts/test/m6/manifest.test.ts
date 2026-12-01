/**
 * Manifeste contractuel de M6 : lint des registres (`@biovigil/tools-contracts`) exécuté sur le
 * manifeste, couverture des registres 04 §2 (règles `M6_*`) et §3.3 (`submission.*`,
 * abonnements des colonnes 3 et 4).
 */
import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  RULE_CODE_REGISTRY,
  activeRulesOf,
  deadlineRuleDefSchema,
  permissionDefSchema,
  taskTypeDefSchema,
  eventSubscriptionDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import {
  M6_CONTRACT_MANIFEST,
  M6_DEADLINE_RULES,
  M6_PERMISSIONS,
  M6_PERMISSION_CODES,
  M6_ROUTES,
  M6_SUBSCRIPTIONS,
  M6_SUBSCRIPTIONS_REMOVAL_REQUESTED,
  M6_SUBSCRIPTIONS_REMOVED,
  M6_TASK_TYPES,
  SUBMISSION_EVENTS,
} from '../../src/m6/index.js';

interface LintModule {
  lintManifest(m: BiovigilModuleManifest): string[];
  lintManifests(m: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly BiovigilModuleManifest['events'][number][]): string[];
}

/** Lint des registres de `tools/contracts` (import dynamique : hors du `rootDir` du paquet). */
async function loadLint(): Promise<LintModule> {
  const url = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
  return (await import(/* @vite-ignore */ url)) as LintModule;
}

describe('manifeste M6 et lint des registres (M0-59)', () => {
  it('le lint des registres est vert sur le manifeste M6', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(M6_CONTRACT_MANIFEST)).toEqual([]);
    expect(lint.lintManifests([M6_CONTRACT_MANIFEST])).toEqual([]);
    expect(lint.lintEventDefs(SUBMISSION_EVENTS)).toEqual([]);
  });

  it('le lint détecte un manifeste M6 non conforme', async () => {
    const lint = await loadLint();
    const bad: BiovigilModuleManifest = {
      ...M6_CONTRACT_MANIFEST,
      subscriptions: [
        { consumer: 'm6.self', event: 'submission.receipt.confirmed' },
        { consumer: 'm6.unknown', event: 'icsr.case.created' },
      ],
    };
    const errors = lint.lintManifest(bad);
    expect(errors.some((e) => e.includes('SUBSCRIPTION_SELF'))).toBe(true);
    expect(errors.some((e) => e.includes('SUBSCRIPTION_UNDECLARED'))).toBe(true);
  });

  it('publie exactement les 25 événements submission.* du registre', () => {
    const declared = SUBMISSION_EVENTS.map((e) => e.name).sort();
    const registered = EVENT_REGISTRY.filter((e) => e.emitter === 'm6')
      .map((e) => e.name)
      .sort();
    expect(declared).toEqual(registered);
    expect(declared).toHaveLength(25);
    for (const e of SUBMISSION_EVENTS) {
      expect(e.owner).toBe('m6');
      expect(e.schemaVersion).toBe(1);
    }
  });

  it('déclare les 11 règles actives M6_* du registre, avec leur forme', () => {
    const codes = M6_DEADLINE_RULES.map((r) => r.code).sort();
    expect(codes).toEqual(
      activeRulesOf('m6')
        .map((r) => r.code)
        .sort(),
    );
    expect(codes).toHaveLength(11);
    for (const rule of M6_DEADLINE_RULES) {
      expect(() => deadlineRuleDefSchema.parse(rule)).not.toThrow();
      const reg = RULE_CODE_REGISTRY.find((r) => r.code === rule.code);
      expect(reg?.shape, rule.code).toBe(rule.computation.kind);
      expect(rule.holidayPolicy).toBe('none');
    }
  });

  it('chaque tâche citée par une règle est déclarée', () => {
    const tasks = new Set(M6_TASK_TYPES.map((t) => t.code));
    for (const t of M6_TASK_TYPES) expect(() => taskTypeDefSchema.parse(t)).not.toThrow();
    for (const r of M6_DEADLINE_RULES) if (r.taskType) expect(tasks.has(r.taskType)).toBe(true);
  });

  it('couvre chaque événement dont la colonne 3 ou 4 désigne M6 (abonné ou retrait demandé)', () => {
    const designating = EVENT_REGISTRY.filter((e) =>
      [...e.declaredConsumers, ...e.announcedConsumers].includes('m6'),
    ).map((e) => e.name);
    const subscribed = M6_SUBSCRIPTIONS.map((s) => s.event);
    const covered = [...subscribed, ...M6_SUBSCRIPTIONS_REMOVAL_REQUESTED].sort();
    expect(covered).toEqual([...designating].sort());
    // Colonne 3 : tous les abonnements déjà déclarés par M6 sont présents.
    const declared = EVENT_REGISTRY.filter((e) => e.declaredConsumers.includes('m6')).map(
      (e) => e.name,
    );
    for (const name of declared) expect(subscribed).toContain(name);
    for (const s of M6_CONTRACT_MANIFEST.subscriptions ?? []) {
      expect(() => eventSubscriptionDefSchema.parse(s)).not.toThrow();
    }
  });

  it('les 10 abonnements retirés ne désignent plus M6 au registre (M0-59b)', () => {
    expect(M6_SUBSCRIPTIONS_REMOVAL_REQUESTED).toEqual([]);
    expect(M6_SUBSCRIPTIONS_REMOVED).toHaveLength(10);
    for (const name of M6_SUBSCRIPTIONS_REMOVED) {
      const reg = EVENT_REGISTRY.find((e) => e.name === name);
      expect(reg, name).toBeDefined();
      expect([...reg!.declaredConsumers, ...reg!.announcedConsumers], name).not.toContain('m6');
    }
  });

  it('permissions m6.* valides, et chaque route exige une permission déclarée ou « public »', () => {
    for (const p of M6_PERMISSIONS) expect(() => permissionDefSchema.parse(p)).not.toThrow();
    expect(M6_PERMISSIONS.map((p) => p.code)).toEqual([...M6_PERMISSION_CODES]);
    const known = new Set<string>([...M6_PERMISSION_CODES, 'public']);
    for (const r of M6_ROUTES) expect(known.has(r.access), r.operationId).toBe(true);
    // Seul le récepteur AS2 est public.
    expect(M6_ROUTES.filter((r) => r.access === 'public').map((r) => r.path)).toEqual([
      '/api/v1/m6/inbound/as2',
    ]);
  });

  it('chaque événement publié par une route a son schéma, et chaque événement a une source', () => {
    const names = new Set<string>(SUBMISSION_EVENTS.map((e) => e.name));
    const fromRoutes = new Set<string>();
    for (const r of M6_ROUTES) {
      for (const e of r.events ?? []) {
        expect(names.has(e), e).toBe(true);
        fromRoutes.add(e);
      }
    }
    // Événements publiés par le travailleur (file, accusés, échéances) plutôt que par une route.
    const workerOnly = [
      'submission.transmission.sent',
      'submission.transmission.failed',
      'submission.certificate.expiring',
    ];
    for (const n of names) {
      expect(fromRoutes.has(n) || workerOnly.includes(n), n).toBe(true);
    }
  });
});
