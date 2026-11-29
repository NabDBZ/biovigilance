/** Tâche répétée BullMQ du travailleur d'échéances (Redis local, file à nom unique). */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DeadlineSchedulerRunner, type TickReport } from '../../src/index.js';
import { REDIS_URL, hasRedis } from '../service/helpers.js';

async function waitFor(cond: () => boolean, timeoutMs = 10_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('condition non atteinte');
}

describe.skipIf(!hasRedis)('DeadlineSchedulerRunner (BullMQ)', () => {
  it('déclenche le cycle à intervalle régulier et s’arrête proprement', async () => {
    const url = new URL(REDIS_URL!);
    const connection = {
      host: url.hostname,
      port: Number(url.port || 6379),
      maxRetriesPerRequest: null,
    };
    let ticks = 0;
    const reports: TickReport[] = [];
    const errors: unknown[] = [];
    const runner = new DeadlineSchedulerRunner({
      scheduler: {
        tick: async () => {
          ticks += 1;
          if (ticks === 2) throw new Error('échec simulé');
          return { missed: 0, reminders: 0, escalations: 0, failures: 0 };
        },
      },
      connection,
      queueName: `biovigil-test-m045-${randomBytes(4).toString('hex')}`,
      everyMs: 100,
      onTick: (r) => reports.push(r),
      onError: (e) => errors.push(e),
    });
    await runner.start();
    await waitFor(() => ticks >= 3);
    expect(reports.length).toBeGreaterThanOrEqual(1);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    await runner.removeSchedule();
    await runner.queue.obliterate({ force: true });
    await runner.close();
  });
});
