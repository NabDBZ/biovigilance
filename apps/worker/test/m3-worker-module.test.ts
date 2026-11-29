// Branchement de M3 dans le registre du travailleur (REQ-M3-020 : passe à 02 h HE).
import { randomBytes } from 'node:crypto';
import { Queue } from 'bullmq';
import { connectionFromUrl } from '@biovigil/events';
import { describe, expect, it } from 'vitest';
import { WORKER_MODULES } from '../src/modules/index.js';
import { m3QueueName, m3WorkerModule } from '../src/modules/m3.js';
import { M3_DAILY_CRON, M3_DAILY_SCHEDULER } from '../src/m3/scheduler.js';

const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;

describe('M3 dans WORKER_MODULES', () => {
  it('est inscrit au registre et nomme sa file', () => {
    expect(WORKER_MODULES).toContain(m3WorkerModule);
    expect(m3QueueName({}, 'biovigil')).toBe('m3-literature');
    expect(m3QueueName({}, 'test-x')).toBe('test-x-m3-literature');
    expect(m3QueueName({ M3_DAILY_QUEUE_NAME: 'q' }, 'test-x')).toBe('q');
  });

  it('se désactive par M3_SCHEDULER=off', () => {
    expect(
      m3WorkerModule({ env: { M3_SCHEDULER: 'off' }, queuePrefix: 'x' } as never),
    ).toBeUndefined();
  });

  it.skipIf(!REDIS_URL)('@REQ-M3-020 déclare la passe quotidienne répétée à 02 h HE', async () => {
    const prefix = `bv-w3-${randomBytes(4).toString('hex')}`;
    const connection = connectionFromUrl(REDIS_URL!);
    const runtime = m3WorkerModule({ env: {}, queuePrefix: prefix, connection } as never)!;
    await runtime.start();
    const queue = new Queue(`${prefix}-m3-literature`, { connection });
    try {
      const schedulers = await queue.getJobSchedulers();
      const s = schedulers.find((x) => x.key === M3_DAILY_SCHEDULER);
      expect(s?.pattern).toBe(M3_DAILY_CRON);
      expect(s?.tz).toBe('America/Toronto');
    } finally {
      await runtime.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});
