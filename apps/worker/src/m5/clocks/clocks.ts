/**
 * Horloges de M5 dans le travailleur (lot M5-04, spec §6 famille B) : chaque jour à 03 h 15 HE,
 * une tâche répétée (`m5-clocks`) demande à l'API de M5 d'évaluer les horloges de norme de
 * Santé Canada (`AuthorizationService.evaluateClocks` : dépassement → alerte `standard_exceeded`
 * une fois, crédit de 25 % au frais attendu, prévision du jalon). Les horloges de norme ne
 * s'escaladent pas ; les obligations de Biomed (famille A) suivent le cycle des échéances de M0.
 *
 * {@link InlineM5Clocks} rejoue la même passe sans Redis (tests, démonstration).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { M5_CLOCKS_QUEUE, m5QueueName, type M5CommandSink } from '../runner/commands.js';

/** Motif cron (HE) de la passe quotidienne des horloges. */
export const M5_CLOCKS_CRON = '15 3 * * *';
/** Identifiant de la tâche répétée. */
export const M5_CLOCKS_SCHEDULER = 'm5-clocks-daily';

/** Date civile HE d'un instant. */
export function torontoDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Passe quotidienne sans Redis (au plus une par jour HE). */
export class InlineM5Clocks {
  private last?: string;

  constructor(
    private readonly sink: M5CommandSink,
    private readonly clock: { now(): Date },
  ) {}

  async tick(): Promise<boolean> {
    const now = this.clock.now();
    const day = torontoDay(now);
    if (this.last === day) return false;
    this.last = day;
    await this.sink.send({ kind: 'evaluate_clocks', asOf: now.toISOString() });
    return true;
  }
}

/** Options de la file des horloges. */
export interface M5ClocksRunnerOptions {
  sink: M5CommandSink;
  connection: ConnectionOptions;
  queuePrefix: string;
  now?: () => Date;
  cron?: string;
  onError?: (error: unknown) => void;
}

/** Tâche répétée quotidienne des horloges de norme. */
export class M5ClocksRunner {
  readonly queueName: string;
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M5ClocksRunnerOptions) {
    this.queueName = m5QueueName(opts.queuePrefix, M5_CLOCKS_QUEUE);
  }

  async start(): Promise<void> {
    const now = this.opts.now ?? (() => new Date());
    this.queue = new Queue(this.queueName, { connection: this.opts.connection });
    this.worker = new Worker(
      this.queueName,
      async () => {
        await this.opts.sink.send({ kind: 'evaluate_clocks', asOf: now().toISOString() });
      },
      { connection: this.opts.connection, concurrency: 1 },
    );
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.queue.upsertJobScheduler(
      M5_CLOCKS_SCHEDULER,
      { pattern: this.opts.cron ?? M5_CLOCKS_CRON, tz: 'America/Toronto' },
      { name: 'evaluate_clocks', data: {} },
    );
  }

  /** Déclenche une passe immédiate (tests, rattrapage). */
  async runNow(): Promise<void> {
    await this.queue?.add('evaluate_clocks', {}, { removeOnComplete: true });
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
