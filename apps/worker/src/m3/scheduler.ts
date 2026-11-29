/**
 * Planificateur quotidien de M3 (lot M3-05 ; spec §3.1 étape 2) : chaque jour à **02 h HE**
 * (heures creuses du NCBI, REQ-M3-020), une tâche BullMQ répétée (`m3-daily`) appelle le
 * processeur de l'API ({@link M3DailyProcessor}) : activation des stratégies dont
 * `effectiveFrom` est atteint, puis planification et exécution des fenêtres dues
 * (`RunService.planDue`), relance des exécutions en échec, et le 1er du mois l'échantillon du
 * contrôle qualité. La logique vit dans l'API ; ce module ne fait qu'ordonnancer.
 * {@link InlineM3Scheduler} rejoue la même passe sans Redis (tests, démonstration).
 *
 * Aucun registre de modules n'existe encore dans le travailleur : le branchement dans
 * `worker.ts` reste à faire par la coquille (signalé au rapport du lot).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { M3_RUN_HOUR_ET } from './pubmed/off-peak.js';

/** Nom de la file de M3. */
export const M3_QUEUE = 'm3-literature';
/** Identifiant de la tâche répétée quotidienne. */
export const M3_DAILY_SCHEDULER = 'm3-daily';
/** Motif cron (HE) de la passe quotidienne. */
export const M3_DAILY_CRON = `0 ${M3_RUN_HOUR_ET} * * *`;

/** Bilan d'une passe. */
export interface M3DailyOutcome {
  runDate: string;
  activated: number;
  runs: number;
  retried: number;
  qcSampled: boolean;
}

/** Processeur de la passe quotidienne (implémenté par l'API de M3). */
export interface M3DailyProcessor {
  daily(runDate: string): Promise<M3DailyOutcome>;
}

/** Date civile HE d'un instant. */
export function torontoDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Passe quotidienne sans Redis. */
export class InlineM3Scheduler {
  private last?: string;

  constructor(
    private readonly processor: M3DailyProcessor,
    private readonly clock: { now(): Date },
  ) {}

  /** Exécute la passe si elle n'a pas déjà eu lieu ce jour-là (HE), à partir de 02 h HE. */
  async tick(): Promise<M3DailyOutcome | undefined> {
    const now = this.clock.now();
    const day = torontoDate(now);
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Toronto',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(now),
    );
    if (this.last === day || hour < M3_RUN_HOUR_ET) return undefined;
    this.last = day;
    return this.processor.daily(day);
  }
}

/** File BullMQ de M3 (passe quotidienne répétée à 02 h HE). */
export class M3SchedulerQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly clock: { now(): Date } = { now: () => new Date() },
  ) {
    this.queue = new Queue(M3_QUEUE, { connection });
  }

  /** Déclare la tâche répétée (idempotent). */
  async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      M3_DAILY_SCHEDULER,
      { pattern: M3_DAILY_CRON, tz: 'America/Toronto' },
      { name: 'daily', data: {} },
    );
  }

  /** Démarre le consommateur. */
  start(processor: M3DailyProcessor): void {
    this.worker = new Worker(
      M3_QUEUE,
      async (job) => {
        const data = job.data as { runDate?: string };
        return processor.daily(data.runDate ?? torontoDate(this.clock.now()));
      },
      { connection: this.connection, concurrency: 1 },
    );
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
