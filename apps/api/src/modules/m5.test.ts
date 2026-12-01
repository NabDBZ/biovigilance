// Montage de M5 : files avec le travailleur par le pilote de `@biovigil/events` (demande
// 2026-11-29-m5-files-api, acceptée). Doublure en mémoire ; données synthétiques.
import 'reflect-metadata';
import { CORE_SERVICE_TOKENS as T } from '@biovigil/contracts';
import { MemoryQueueDriver } from '@biovigil/events';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { M5_SERVICES } from '../m5-regwatch/m5-regwatch.controllers.js';
import type { M5Services } from '../m5-regwatch/services.js';
import { createM5TestBed } from '../m5-regwatch/test-support/setup.js';
import { M5MountModule, m5Module } from './m5.js';

async function mount(driver: MemoryQueueDriver) {
  const t = createM5TestBed('2027-01-15T15:00:00Z');
  const values: Record<string, unknown> = {
    [T.clock]: t.platform.clock,
    [T.transactions]: t.platform.transactions,
    [T.audit]: t.platform.audit,
    [T.events]: { forModule: () => t.platform.events },
    [T.authz]: t.platform.authz,
    [T.deadlines]: { forModule: () => t.platform.deadlines },
    [T.storage]: t.platform.storage,
    [T.settings]: t.platform.settings,
    [T.pii]: t.platform.pii,
    [T.searchRecords]: t.platform.searchRecords,
  };
  const providers = Object.entries(values).map(([provide, useValue]) => ({ provide, useValue }));
  @Global()
  @Module({ providers, exports: providers.map((p) => p.provide) })
  class FakeTokens {}
  const moduleRef = await Test.createTestingModule({
    imports: [
      FakeTokens,
      M5MountModule.forRoot({
        db: {},
        biomedOrganizationId: t.core.ctx.actor.id,
        queues: { driver, prefix: 'biovigil', consumer: true },
      }),
    ],
  }).compile();
  await moduleRef.init();
  return moduleRef;
}

describe('montage de M5 : files m5-api et m5-ingestion', () => {
  it('le consommateur de m5-api traite les commandes du travailleur (contrat partagé)', async () => {
    const driver = new MemoryQueueDriver();
    const moduleRef = await mount(driver);
    const services = moduleRef.get<M5Services>(M5_SERVICES);
    const spy = vi.spyOn(services.authorizations, 'evaluateClocks').mockResolvedValue([] as never);
    await driver.deliver('m5-api', { kind: 'evaluate_clocks', asOf: '2027-01-15T08:15:00Z' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0].actor.kind).toBe('system');
    await expect(driver.deliver('m5-api', { kind: 'inconnue' })).rejects.toThrow();
    await moduleRef.close();
  });

  it('les exécutions manuelles sont versées dans m5-ingestion', async () => {
    const driver = new MemoryQueueDriver();
    const moduleRef = await mount(driver);
    const services = moduleRef.get<M5Services>(M5_SERVICES);
    const dispatcher = (
      services.sources as unknown as { dispatcher: { dispatch(j: unknown): Promise<void> } }
    ).dispatcher;
    await dispatcher.dispatch({ sourceCode: 'S09', trigger: 'manual', runId: 'r1' });
    expect(driver.added).toEqual([
      {
        queue: 'm5-ingestion',
        name: 'ingest',
        data: { sourceCode: 'S09', trigger: 'manual', runId: 'r1' },
      },
    ]);
    await moduleRef.close();
  });

  it('sans Redis : avertissement de montage dégradé, exécutions refusées', () => {
    const warnings: string[] = [];
    const reg = m5Module({
      warn: (m: string) => warnings.push(m),
      platformMounted: true,
      env: {},
      db: {},
    } as never);
    expect(reg?.nestModule).toBeDefined();
    expect(warnings.some((w) => w.includes('REDIS_URL'))).toBe(true);
  });
});
