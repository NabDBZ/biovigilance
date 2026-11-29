/**
 * Planification BullMQ du travailleur d'échéances : une tâche répétée (`upsertJobScheduler`,
 * chaque minute par défaut) déclenche {@link DeadlineScheduler.tick}. Plusieurs processus
 * peuvent tourner : BullMQ ne crée qu'une tâche par intervalle et les verrous de ligne rendent
 * chaque rappel idempotent.
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { DeadlineScheduler, TickReport } from './scheduler.js';

/** File des cycles du travailleur d'échéances. */
export const DEADLINES_QUEUE = 'biovigil-deadlines';
/** Identifiant de la tâche répétée. */
export const DEADLINES_TICK_SCHEDULER = 'deadlines-tick';
/** Intervalle par défaut (M0 §6.1 : chaque minute). */
export const DEADLINES_TICK_EVERY_MS = 60_000;

/** Options du lanceur. */
export interface DeadlineSchedulerRunnerOptions {
  scheduler: Pick<DeadlineScheduler, 'tick'>;
  connection: ConnectionOptions;
  queueName?: string;
  everyMs?: number;
  onTick?: (report: TickReport) => void;
  onError?: (error: unknown) => void;
}

/** Tâche répétée BullMQ + consommateur. */
export class DeadlineSchedulerRunner {
  readonly queue: Queue;
  private worker?: Worker;
  private readonly opts: DeadlineSchedulerRunnerOptions;

  constructor(opts: DeadlineSchedulerRunnerOptions) {
    this.opts = opts;
    this.queue = new Queue(opts.queueName ?? DEADLINES_QUEUE, { connection: opts.connection });
    this.queue.on('error', (error) => opts.onError?.(error));
  }

  /** Enregistre la tâche répétée et démarre le consommateur. */
  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      DEADLINES_TICK_SCHEDULER,
      { every: this.opts.everyMs ?? DEADLINES_TICK_EVERY_MS },
      { name: 'tick', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(
      this.queue.name,
      async () => {
        const report = await this.opts.scheduler.tick();
        this.opts.onTick?.(report);
        return report;
      },
      { connection: this.opts.connection, concurrency: 1 },
    );
    this.worker.on('failed', (_job, error) => this.opts.onError?.(error));
    this.worker.on('error', (error) => this.opts.onError?.(error));
    await this.worker.waitUntilReady();
  }

  /** Arrête le consommateur (attend le cycle en cours) et ferme la file. */
  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }

  /** Supprime la tâche répétée (désinstallation, tests). */
  async removeSchedule(): Promise<void> {
    await this.queue.removeJobScheduler(DEADLINES_TICK_SCHEDULER);
  }
}
