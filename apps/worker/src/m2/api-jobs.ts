/**
 * Client des tâches de fond de M2 : le travailleur ordonnance, l'API exécute
 * (`POST /api/v1/m2/jobs/:job/run`, compte de service ; décision AM du 2026-11-29 : le code
 * métier de M2 vit dans `apps/api`). Le corps de réponse ne porte que des compteurs (aucune PII).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';

/** Tâche de fond de M2 (contrat `M2_JOBS`). */
export type M2WorkerJob =
  | 'asr_tick'
  | 'detection_due'
  | 'foreign_watch_due'
  | 'commitments_overdue';

/** Bilan renvoyé par l'API. */
export interface M2JobRunResult {
  job: M2WorkerJob;
  ranAt: string;
  counts: Record<string, number>;
}

/** Options du client. */
export interface M2ApiJobsClientOptions {
  /** URL de base de l'API (ex. `http://api:3000`). */
  baseUrl: string;
  /** Jeton du compte de service du travailleur (jamais journalisé). */
  token: string;
  fetch?: typeof fetch;
  /** Délai maximal d'un appel (ms). */
  timeoutMs?: number;
}

/** Erreur d'appel de l'API (statut et code d'erreur seulement). */
export class M2ApiJobError extends Error {
  constructor(
    readonly job: M2WorkerJob,
    readonly status: number,
    readonly code?: string,
  ) {
    super(`m2 job ${job} : HTTP ${status}${code ? ` ${code}` : ''}`);
  }
}

/** Client HTTP des tâches de fond. */
export class M2ApiJobsClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: M2ApiJobsClientOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
  }

  async run(job: M2WorkerJob): Promise<M2JobRunResult> {
    const url = new URL(`/api/v1/m2/jobs/${job}/run`, this.opts.baseUrl);
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.opts.token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 120_000),
    });
    if (!res.ok) {
      let code: string | undefined;
      try {
        code = ((await res.json()) as { code?: string }).code;
      } catch {
        code = undefined;
      }
      throw new M2ApiJobError(job, res.status, code);
    }
    return (await res.json()) as M2JobRunResult;
  }
}

/** Options d'une file répétée générique. */
export interface M2RepeatQueueOptions {
  queueName: string;
  schedulerId: string;
  everyMs: number;
  connection: ConnectionOptions;
  run(): Promise<unknown>;
  onError?: (e: unknown) => void;
}

/** File BullMQ répétée (concurrence 1) qui appelle `run` à chaque cycle. */
export class M2RepeatQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M2RepeatQueueOptions) {
    this.queue = new Queue(opts.queueName, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      this.opts.schedulerId,
      { every: this.opts.everyMs },
      { name: 'run', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(this.queue.name, async () => this.opts.run(), {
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

  async removeSchedule(): Promise<void> {
    await this.queue.removeJobScheduler(this.opts.schedulerId);
  }
}
