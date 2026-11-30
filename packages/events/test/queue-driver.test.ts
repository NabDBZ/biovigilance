// Pilote de files des modules hébergés par l'API (demande 2026-11-29-m5-files-api, acceptée).
import { describe, expect, it } from 'vitest';
import { MemoryQueueDriver, connectionFromUrl, createQueueDriver } from '../src/index.js';
import { REDIS_URL, hasRedis, uniqueQueueName, waitFor } from './helpers.js';

describe('MemoryQueueDriver', () => {
  it('livre une tâche déposée au consommateur de la même file', async () => {
    const d = new MemoryQueueDriver();
    const got: unknown[] = [];
    d.worker<{ n: number }>('q', async (data) => void got.push(data));
    await d.queue<{ n: number }>('q').add('job', { n: 1 });
    await d.deliver('q', { n: 2 });
    expect(got).toEqual([{ n: 1 }, { n: 2 }]);
    expect(d.added).toEqual([{ queue: 'q', name: 'job', data: { n: 1 } }]);
  });
});

describe.skipIf(!hasRedis)('createQueueDriver (BullMQ)', () => {
  it('une tâche déposée est consommée puis les files se ferment', async () => {
    const driver = createQueueDriver(connectionFromUrl(REDIS_URL as string));
    const name = uniqueQueueName('driver');
    const got: { data: unknown; jobName: string }[] = [];
    const worker = driver.worker<{ k: string }>(name, async (data, jobName) => {
      got.push({ data, jobName });
    });
    const queue = driver.queue<{ k: string }>(name);
    await queue.add('apply', { k: 'v' }, { attempts: 1 });
    await waitFor(() => got.length === 1);
    expect(got[0]).toEqual({ data: { k: 'v' }, jobName: 'apply' });
    await worker.close();
    await queue.close();
  });
});
