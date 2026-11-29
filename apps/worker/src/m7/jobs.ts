/**
 * Tâches planifiées de M7 (lots M7-20, M7-23, M7-26, M7-30) : une file BullMQ unique
 * (`m7-jobs`), une tâche répétée par travail (revues, indicateurs, trousse hors ligne, veille).
 * Le travailleur ne fait qu'ordonnancer : chaque travail appelle un processeur fourni par l'API
 * (services de `apps/api/src/m7-quality`). {@link InlineM7Jobs} rejoue les mêmes travaux sans
 * Redis (tests, exécution manuelle).
 *
 * Branchement : le travailleur n'a pas de registre des modules ; à brancher dans `worker.ts`
 * par l'orchestrateur (une ligne : `new M7JobQueue({ jobs: M7_JOBS(processors), connection })`).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';

/** File des tâches de M7. */
export const M7_JOBS_QUEUE = 'm7-jobs';

/** Travail planifié de M7. */
export interface M7JobDef {
  /** Nom unique (`m7.<lot>.<travail>`). */
  name: string;
  /** Intervalle de répétition. */
  everyMs: number;
  /** Exécution (idempotente) ; renvoie un bilan sans PII. */
  run(): Promise<Record<string, number>>;
}

/** Options de la file. */
export interface M7JobQueueOptions {
  jobs: readonly M7JobDef[];
  connection: ConnectionOptions;
  queueName?: string;
  onResult?: (name: string, r: Record<string, number>) => void;
  onError?: (e: unknown) => void;
}

/** File BullMQ des tâches de M7 (concurrence 1). */
export class M7JobQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M7JobQueueOptions) {
    this.queue = new Queue(opts.queueName ?? M7_JOBS_QUEUE, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  async start(): Promise<void> {
    for (const j of this.opts.jobs) {
      await this.queue.upsertJobScheduler(
        j.name,
        { every: j.everyMs },
        { name: j.name, opts: { removeOnComplete: 100, removeOnFail: 100 } },
      );
    }
    const byName = new Map(this.opts.jobs.map((j) => [j.name, j]));
    this.worker = new Worker(
      this.queue.name,
      async (job) => {
        const def = byName.get(job.name);
        if (!def) return {};
        const r = await def.run();
        this.opts.onResult?.(def.name, r);
        return r;
      },
      { connection: this.opts.connection, concurrency: 1 },
    );
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.worker.waitUntilReady();
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }

  async removeSchedules(): Promise<void> {
    for (const j of this.opts.jobs) await this.queue.removeJobScheduler(j.name);
  }
}

/** Pilote sans Redis : exécute un travail (ou tous) à la demande. */
export class InlineM7Jobs {
  readonly results: { name: string; result: Record<string, number> }[] = [];

  constructor(private readonly jobs: readonly M7JobDef[]) {}

  async run(name?: string): Promise<Record<string, number>[]> {
    const out: Record<string, number>[] = [];
    for (const j of this.jobs.filter((x) => !name || x.name === name)) {
      const result = await j.run();
      this.results.push({ name: j.name, result });
      out.push(result);
    }
    return out;
  }
}

/** Un jour. */
export const DAY_MS = 86_400_000;
