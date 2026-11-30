/**
 * Pilote de files BullMQ pour les modules métier hébergés par l'API (demande
 * `2026-11-29-m5-files-api.md`, acceptée) : une file (`queue`) pour déposer des tâches et un
 * consommateur (`worker`) pour les traiter, sur une connexion Redis partagée. Les modules ne
 * dépendent ainsi que de cette interface (doublure en test), avec la même version de BullMQ que
 * le relais d'outbox.
 *
 * ```ts
 * const driver = createQueueDriver(connectionFromUrl(env.REDIS_URL));
 * const q = driver.queue<Cmd>('m5-ingestion');
 * await q.add('ingest', cmd);
 * const w = driver.worker<Cmd>('m5-api', async (cmd) => handle(cmd));
 * // arrêt : await w.close(); await q.close();
 * ```
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions, type JobsOptions } from 'bullmq';

/** File d'un pilote. */
export interface DriverQueue<T> {
  add(name: string, data: T, opts?: JobsOptions): Promise<unknown>;
  /** Tâche répétée (`every` en millisecondes), idempotente par identifiant. */
  repeat?(schedulerId: string, everyMs: number, name: string, data?: T): Promise<void>;
  close(): Promise<void>;
}

/** Consommateur d'un pilote. */
export interface DriverWorker {
  close(): Promise<void>;
}

/** Options d'un consommateur. */
export interface DriverWorkerOptions {
  /** Tâches traitées en parallèle (défaut 1). */
  concurrency?: number;
  /** Erreur d'une tâche ou de la connexion (sans charge utile). */
  onError?: (error: unknown) => void;
}

/** Pilote de files (BullMQ en production ; doublure en mémoire en test). */
export interface QueueDriver {
  queue<T>(name: string): DriverQueue<T>;
  worker<T>(
    name: string,
    handler: (data: T, jobName: string) => Promise<unknown>,
    opts?: DriverWorkerOptions,
  ): DriverWorker;
}

/** Options par défaut d'une tâche : réessais espacés, historique borné. */
export const DEFAULT_DRIVER_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: 500,
  removeOnFail: 1000,
};

/** Pilote BullMQ sur une connexion Redis (`connectionFromUrl`). */
export function createQueueDriver(connection: ConnectionOptions): QueueDriver {
  return {
    queue<T>(name: string): DriverQueue<T> {
      const q = new Queue(name, { connection });
      q.on('error', () => undefined);
      return {
        add: (jobName, data, opts) =>
          q.add(jobName, data as never, { ...DEFAULT_DRIVER_JOB_OPTIONS, ...(opts ?? {}) }),
        async repeat(schedulerId, everyMs, jobName, data) {
          await q.upsertJobScheduler(
            schedulerId,
            { every: everyMs },
            {
              name: jobName,
              ...(data === undefined ? {} : { data: data as never }),
              opts: { removeOnComplete: 100, removeOnFail: 100 },
            },
          );
        },
        close: () => q.close(),
      };
    },
    worker<T>(
      name: string,
      handler: (data: T, jobName: string) => Promise<unknown>,
      opts: DriverWorkerOptions = {},
    ): DriverWorker {
      const w = new Worker(name, async (job) => handler(job.data as T, job.name), {
        connection,
        concurrency: opts.concurrency ?? 1,
      });
      w.on('failed', (_job, e) => opts.onError?.(e));
      w.on('error', (e) => opts.onError?.(e));
      return { close: () => w.close() };
    },
  };
}

/** Doublure en mémoire : les tâches déposées sont traitées par le consommateur de même nom. */
export class MemoryQueueDriver implements QueueDriver {
  readonly added: { queue: string; name: string; data: unknown }[] = [];
  private readonly handlers = new Map<string, (data: unknown, name: string) => Promise<unknown>>();

  queue<T>(name: string): DriverQueue<T> {
    return {
      add: async (jobName, data) => {
        this.added.push({ queue: name, name: jobName, data: structuredClone(data) });
        const h = this.handlers.get(name);
        return h ? h(structuredClone(data), jobName) : undefined;
      },
      repeat: async () => undefined,
      close: async () => undefined,
    };
  }

  worker<T>(name: string, handler: (data: T, jobName: string) => Promise<unknown>): DriverWorker {
    this.handlers.set(name, handler as (data: unknown, name: string) => Promise<unknown>);
    return { close: async () => void this.handlers.delete(name) };
  }

  /** Livre une tâche au consommateur d'une file (simule le travailleur). */
  async deliver(queue: string, data: unknown, jobName = 'job'): Promise<unknown> {
    const h = this.handlers.get(queue);
    if (!h) throw new Error(`aucun consommateur pour ${queue}`);
    return h(structuredClone(data), jobName);
  }
}
