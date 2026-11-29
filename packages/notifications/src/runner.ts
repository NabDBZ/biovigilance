/**
 * Planification BullMQ des envois courriel : envoi immédiat (chaque minute) et résumé quotidien
 * (08:00 heure de l'Est). Sans effet tant que `notifications.email_enabled` vaut `false`.
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { EmailDispatchReport, EmailDispatcher } from './dispatcher.js';

/** File des envois de notifications. */
export const NOTIFICATIONS_QUEUE = 'biovigil-notifications';
/** Tâche d'envoi immédiat. */
export const EMAIL_IMMEDIATE_JOB = 'email-immediate';
/** Tâche du résumé quotidien. */
export const EMAIL_DIGEST_JOB = 'email-digest';
/** Résumé quotidien : 08:00 America/Toronto. */
export const EMAIL_DIGEST_CRON = '0 8 * * *';

/** Options du lanceur. */
export interface NotificationRunnerOptions {
  dispatcher: Pick<EmailDispatcher, 'dispatchImmediate' | 'dispatchDigest'>;
  connection: ConnectionOptions;
  queueName?: string;
  everyMs?: number;
  onReport?: (job: string, report: EmailDispatchReport) => void;
  onError?: (error: unknown) => void;
}

/** Tâches répétées des envois courriel. */
export class NotificationRunner {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: NotificationRunnerOptions) {
    this.queue = new Queue(opts.queueName ?? NOTIFICATIONS_QUEUE, { connection: opts.connection });
    this.queue.on('error', (error) => opts.onError?.(error));
  }

  async start(): Promise<void> {
    const keep = { removeOnComplete: 100, removeOnFail: 100 };
    await this.queue.upsertJobScheduler(
      EMAIL_IMMEDIATE_JOB,
      { every: this.opts.everyMs ?? 60_000 },
      { name: EMAIL_IMMEDIATE_JOB, opts: keep },
    );
    await this.queue.upsertJobScheduler(
      EMAIL_DIGEST_JOB,
      { pattern: EMAIL_DIGEST_CRON, tz: 'America/Toronto' },
      { name: EMAIL_DIGEST_JOB, opts: keep },
    );
    this.worker = new Worker(
      this.queue.name,
      async (job) => {
        const report =
          job.name === EMAIL_DIGEST_JOB
            ? await this.opts.dispatcher.dispatchDigest()
            : await this.opts.dispatcher.dispatchImmediate();
        this.opts.onReport?.(job.name, report);
        return report;
      },
      { connection: this.opts.connection, concurrency: 1 },
    );
    this.worker.on('failed', (_job, error) => this.opts.onError?.(error));
    this.worker.on('error', (error) => this.opts.onError?.(error));
    await this.worker.waitUntilReady();
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
