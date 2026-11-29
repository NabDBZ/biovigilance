// M6-12 : file d'envoi BullMQ (REQ-M6-010, REQ-M6-011) — ordonnancement seulement ; la machine à
// états est celle de l'API (`M6TransmissionProcessor`). Processeur synthétique.
import { randomBytes } from 'node:crypto';
import { connectionFromUrl } from '@biovigil/events';
import type {
  M6DispatchCandidate,
  M6DispatchOutcome,
  M6TransmissionProcessor,
} from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { InlineM6Dispatcher, M6TransmissionQueue } from '../src/m6/queue/index.js';
import { REDIS_URL, waitFor } from './helpers.js';

/** Processeur synthétique : une transmission qui échoue `failures` fois puis part. */
class ScriptedProcessor implements M6TransmissionProcessor {
  readonly calls: string[] = [];
  private attempt = 1;
  private done = false;
  constructor(
    private readonly failures: number,
    private readonly clock: { now(): Date },
    private readonly retryMs = 10,
  ) {}
  async listDispatchable(): Promise<M6DispatchCandidate[]> {
    return this.done ? [] : [{ transmissionId: 'tx-1', attempt: this.attempt }];
  }
  async dispatch(id: string): Promise<M6DispatchOutcome> {
    this.calls.push(`${id}#${this.attempt}`);
    if (this.attempt <= this.failures) {
      this.attempt += 1;
      return {
        kind: 'retry',
        transmissionId: id,
        attempt: this.attempt,
        nextRetryAt: new Date(this.clock.now().getTime() + this.retryMs).toISOString(),
        errorCode: 'AS2_CONNECTION_REFUSED',
      };
    }
    this.done = true;
    return { kind: 'sent', transmissionId: id };
  }
}

describe('M6-12 — file d’envoi (travailleur)', () => {
  it('@REQ-M6-011 pilote sans Redis : une passe ne traite que les reprises dues', async () => {
    let now = new Date('2026-12-04T15:00:00Z');
    const clock = { now: () => now };
    const processor = new ScriptedProcessor(1, clock, 60_000);
    const inline = new InlineM6Dispatcher(processor, clock);
    expect((await inline.drain()).map((o) => o.kind)).toEqual(['retry']);
    // Reprise non due : rien.
    const notDue: M6TransmissionProcessor = {
      dispatch: (id) => processor.dispatch(id),
      listDispatchable: async () => [
        {
          transmissionId: 'tx-1',
          attempt: 2,
          nextRetryAt: new Date(now.getTime() + 60_000).toISOString(),
        },
      ],
    };
    expect(await new InlineM6Dispatcher(notDue, clock).drain()).toEqual([]);
    now = new Date(now.getTime() + 60_000);
    expect((await inline.drain()).map((o) => o.kind)).toEqual(['sent']);
    expect(processor.calls).toEqual(['tx-1#1', 'tx-1#2']);
  });

  it.skipIf(!REDIS_URL)(
    '@REQ-M6-010 @REQ-M6-011 BullMQ : tâche idempotente par tentative, reprise différée, balayage',
    async () => {
      const processor = new ScriptedProcessor(2, { now: () => new Date() });
      const outcomes: M6DispatchOutcome[] = [];
      const queue = new M6TransmissionQueue({
        processor,
        connection: connectionFromUrl(REDIS_URL as string),
        queueName: `biovigil-test-m6-${randomBytes(4).toString('hex')}`,
        sweepEveryMs: 60_000,
        onOutcome: (o) => outcomes.push(o),
      });
      try {
        await queue.start();
        // Deux mises en file de la même tentative : une seule tâche.
        await Promise.all([queue.enqueue('tx-1', 1), queue.enqueue('tx-1', 1)]);
        await waitFor(() => outcomes.some((o) => o.kind === 'sent'), 20_000);
        expect(outcomes.map((o) => o.kind)).toEqual(['retry', 'retry', 'sent']);
        expect(processor.calls).toEqual(['tx-1#1', 'tx-1#2', 'tx-1#3']);
        expect(await queue.sweep()).toBe(0);
      } finally {
        await queue.removeSchedule();
        await queue.queue.obliterate({ force: true });
        await queue.close();
      }
    },
  );
});
