// Cycle du planificateur des RSA de M2 (M2-04) : file BullMQ répétée sur Redis local, et pilote
// sans Redis. Le processeur est un double (la logique vit dans l'API).
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InlineM2AsrScheduler, M2AsrQueue, type M2AsrTickResult } from '../src/m2/asr-scheduler.js';

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

describe('M2-04 cycle du planificateur des RSA', () => {
  it('pilote sans Redis : un cycle par appel', async () => {
    let n = 0;
    const inline = new InlineM2AsrScheduler({ tick: async () => ({ created: ++n, locked: 0 }) });
    await inline.runOnce();
    await inline.runOnce();
    expect(inline.results).toEqual([
      { created: 1, locked: 0 },
      { created: 2, locked: 0 },
    ]);
  });

  it('file BullMQ : la tâche répétée appelle le processeur', async () => {
    const url = new URL(REDIS_URL);
    const results: M2AsrTickResult[] = [];
    const q = new M2AsrQueue({
      processor: { tick: async () => ({ created: 0, locked: 1 }) },
      connection: { host: url.hostname, port: Number(url.port || 6379) },
      queueName: `m2-asr-test-${randomBytes(4).toString('hex')}`,
      everyMs: 200,
      onResult: (r) => results.push(r),
    });
    try {
      await q.start();
      const deadline = Date.now() + 10_000;
      while (results.length === 0 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(results[0]).toEqual({ created: 0, locked: 1 });
    } finally {
      await q.removeSchedule();
      await q.queue.obliterate({ force: true });
      await q.close();
    }
  });
});
