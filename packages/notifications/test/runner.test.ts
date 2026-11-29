/** Tâches répétées des envois courriel (Redis local, file à nom unique). */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EMAIL_DIGEST_JOB, EMAIL_IMMEDIATE_JOB, NotificationRunner } from '../src/index.js';
import { REDIS_URL, hasRedis } from './helpers.js';

describe.skipIf(!hasRedis)('NotificationRunner (BullMQ)', () => {
  it('planifie l’envoi immédiat et le résumé quotidien, puis s’arrête proprement', async () => {
    const url = new URL(REDIS_URL!);
    const connection = {
      host: url.hostname,
      port: Number(url.port || 6379),
      maxRetriesPerRequest: null,
    };
    const jobs: string[] = [];
    const errors: unknown[] = [];
    let calls = 0;
    const runner = new NotificationRunner({
      dispatcher: {
        dispatchImmediate: async () => {
          calls += 1;
          if (calls === 2) throw new Error('échec simulé');
          return { sent: 0, failed: 0, disabled: true };
        },
        dispatchDigest: async () => ({ sent: 0, failed: 0, disabled: true }),
      },
      connection,
      queueName: `biovigil-test-m047-${randomBytes(4).toString('hex')}`,
      everyMs: 100,
      onReport: (job) => jobs.push(job),
      onError: (e) => errors.push(e),
    });
    await runner.start();
    const schedulers = await runner.queue.getJobSchedulers();
    expect(schedulers.map((s) => s.key).sort()).toEqual([EMAIL_DIGEST_JOB, EMAIL_IMMEDIATE_JOB]);
    expect(schedulers.find((s) => s.key === EMAIL_DIGEST_JOB)?.tz).toBe('America/Toronto');
    // Déclenche le résumé sans attendre 08:00.
    await runner.queue.add(EMAIL_DIGEST_JOB, {});
    const end = Date.now() + 10_000;
    while (Date.now() < end && !(calls >= 3 && jobs.includes(EMAIL_DIGEST_JOB))) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(jobs).toContain(EMAIL_IMMEDIATE_JOB);
    expect(jobs).toContain(EMAIL_DIGEST_JOB);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    await runner.queue.obliterate({ force: true });
    await runner.close();
  });
});
