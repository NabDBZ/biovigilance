/**
 * Planification de la lecture des agrégats (`m8.pull.cron`, défaut quotidien à 02 h 00 HE) :
 * file BullMQ répétée (concurrence 1) dont le processeur appelle {@link PullService.runAll}.
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { PullService } from './pull.service.js';

/** Cron par défaut : tous les jours à 02 h 00, heure de l'Est (`m8.pull.cron`). */
export const M8_PULL_CRON_DEFAULT = '0 2 * * *';
/** Fenêtre de réception des cas de M1 lue à chaque passe (mois). */
export const M8_CASES_LOOKBACK_MONTHS = 36;

/** Options de la file. */
export interface M8PullQueueOptions {
  queueName: string;
  cron?: string;
  connection: ConnectionOptions;
  service: PullService;
  /** Horloge (tests). */
  now?: () => Date;
  onError?: (e: unknown) => void;
}

/** Fenêtre de réception des cas : du 1er du mois `lookback` mois avant `asOf` à `asOf`. */
export function casesWindow(asOf: Date, lookbackMonths = M8_CASES_LOOKBACK_MONTHS) {
  const day = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  const start = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth() - lookbackMonths, 1));
  return { casesFrom: start.toISOString().slice(0, 10), casesTo: day(asOf) };
}

/** File répétée de lecture des agrégats. */
export class M8PullQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M8PullQueueOptions) {
    this.queue = new Queue(opts.queueName, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  /** Une passe de lecture (aussi appelée par la file). */
  async runOnce(): Promise<unknown> {
    const asOf = (this.opts.now?.() ?? new Date()).toISOString();
    return this.opts.service.runAll({ asOf, ...casesWindow(new Date(asOf)) });
  }

  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'm8-pull',
      { pattern: this.opts.cron ?? M8_PULL_CRON_DEFAULT, tz: 'America/Toronto' },
      { name: 'pull', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(this.queue.name, async () => this.runOnce(), {
      connection: this.opts.connection,
      concurrency: 1,
    });
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.worker.waitUntilReady();
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
