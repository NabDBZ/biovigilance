// File des tâches de M7 hébergée par l'API (décision 2026-11-29b) : doublure du pilote de files.
import 'reflect-metadata';
import { MemoryQueueDriver } from '@biovigil/events';
import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { M7_TOKENS } from '../common/tokens.js';
import { M7JobsHostModule, m7HostedJobs, m7JobsContext } from './host.js';

const ACCOUNT = '019acb00-0000-7000-9000-00000000a7c7';

function fakeServices() {
  return {
    training: { markOverdue: vi.fn(async (_ctx: unknown) => ['a1', 'a2']) },
    capas: { announceDueSoon: vi.fn(async () => ['c1']) },
    continuity: {
      offlineKit: vi.fn(async () => ({ version: 'KIT-x', worklist: { openDeadlines: 3 } })),
    },
  };
}

describe('tâches planifiées de M7 dans l’API', () => {
  it('travaux quotidiens : revues et trousse hors ligne, compte de service sans signature', async () => {
    const s = fakeServices();
    const jobs = m7HostedJobs(s as never, () => m7JobsContext(ACCOUNT));
    expect(jobs.map((j) => j.name)).toEqual(['m7.reviews.daily', 'm7.offline_kit.daily']);
    expect(await jobs[0]!.run()).toEqual({ trainingOverdue: 2, capaDueSoon: 1 });
    expect(await jobs[1]!.run()).toEqual({ exported: 1, openDeadlines: 3 });
    const ctx = s.training.markOverdue.mock.calls[0]?.[0] as ReturnType<typeof m7JobsContext>;
    expect(ctx.actor).toMatchObject({ kind: 'service', id: ACCOUNT });
    expect([...ctx.actor.permissions].some((p) => p.includes('sign'))).toBe(false);
  });

  it('module : la file m7-jobs est consommée par l’API', async () => {
    const s = fakeServices();
    @Module({
      providers: [{ provide: M7_TOKENS.services, useValue: s }],
      exports: [M7_TOKENS.services],
    })
    class FakeQuality {}
    const driver = new MemoryQueueDriver();
    const moduleRef = await Test.createTestingModule({
      imports: [
        M7JobsHostModule.forRoot({ module: FakeQuality }, { driver, serviceAccountId: ACCOUNT }),
      ],
    }).compile();
    await moduleRef.init();
    await driver.deliver('m7-jobs', {}, 'm7.reviews.daily');
    expect(s.training.markOverdue).toHaveBeenCalledTimes(1);
    expect(await driver.deliver('m7-jobs', {}, 'inconnu')).toEqual({});
    await moduleRef.close();
  });
});
