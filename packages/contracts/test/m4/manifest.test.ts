/**
 * Manifeste M4 : exécute le lint des registres de `@biovigil/tools-contracts` (le même code que
 * `lint:registry`) sur le manifeste M4. Le module de lint est chargé dynamiquement : il vit hors
 * de `packages/contracts` (hors `rootDir`), sa forme est donc déclarée ici.
 */
import { describe, expect, it } from 'vitest';
import { EVENT_REGISTRY, type BiovigilModuleManifest, type EventDef } from '../../src/index.js';
import { M4_SUBSCRIPTIONS, SUPPLY_EVENTS, m4Manifest } from '../../src/m4/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintManifests(manifests: readonly BiovigilModuleManifest[]): string[];
  lintEventDefs(defs: readonly EventDef[]): string[];
}

const LINT_MODULE = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_MODULE)) as RegistryLint;

describe('manifeste M4', () => {
  it('passe le lint des registres (événements, règles, abonnements)', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m4Manifest)).toEqual([]);
    expect(lint.lintManifests([m4Manifest])).toEqual([]);
    expect(lint.lintEventDefs([...SUPPLY_EVENTS])).toEqual([]);
  });

  it('le lint détecte un abonnement non déclaré au registre et une règle d’un autre module', async () => {
    const lint = await loadLint();
    const broken: BiovigilModuleManifest = {
      ...m4Manifest,
      subscriptions: [{ consumer: 'm4.bad', event: 'literature.search.completed' }],
      deadlineRules: [{ ...m4Manifest.deadlineRules[0]!, code: 'M5_MARKET_NOTIFICATION_30D' }],
    };
    const errors = lint.lintManifest(broken).join('\n');
    expect(errors).toMatch(/SUBSCRIPTION_/);
    expect(errors).toMatch(/RULE_PREFIX/);
  });

  it('s’abonne à tout événement qui désigne M4 comme consommateur (colonnes 3 et 4 de 04 §3.3)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m4') || e.announcedConsumers.includes('m4'),
    )
      .map((e) => e.name)
      .sort();
    const subscribed = [...new Set(M4_SUBSCRIPTIONS.map((s) => s.event))].sort();
    expect(subscribed).toEqual(expected);
    expect(subscribed).toHaveLength(26);
    expect(M4_SUBSCRIPTIONS).toContainEqual({
      consumer: 'm4.rsd_incident_from_icsr',
      event: 'icsr.case.special_situation_flagged',
    });
  });

  it('en-tête : module m4, contrats ^0.1.0, 40 événements, 41 règles', () => {
    expect(m4Manifest.module).toBe('m4');
    expect(m4Manifest.contractsVersion).toBe('^0.1.0');
    expect(m4Manifest.events).toHaveLength(40);
    expect(m4Manifest.deadlineRules).toHaveLength(41);
  });
});
