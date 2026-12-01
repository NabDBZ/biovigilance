/**
 * Cycle du planificateur des RSA de M2 (lot M2-04 ; M2 §3.1 étapes 3 et 4) : tâche BullMQ
 * répétée (toutes les heures par défaut) qui appelle le processeur de l'API (`AsrScheduler.tick`
 * de `apps/api/src/m2-safety`, interface {@link M2AsrTickProcessor}) : création anticipée des
 * rapports, gel des données passé la DLP, échéances de finalisation. Ce module ne fait
 * qu'ordonnancer ; {@link InlineM2AsrScheduler} rejoue le même cycle sans Redis.
 *
 * Branchement : `apps/worker/src/modules/m2.ts` (registre `WORKER_MODULES`) ; le processeur
 * appelle `POST /api/v1/m2/jobs/asr_tick/run` (compte de service), qui exécute `AsrScheduler.tick`.
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';

/** File du planificateur des RSA. */
export const M2_ASR_QUEUE = 'm2-asr-scheduler';
/** Identifiant de la tâche répétée. */
export const M2_ASR_SCHEDULER = 'm2-asr-tick';
/** Intervalle par défaut (le gel suit la fin de la DLP d'une heure au plus). */
export const M2_ASR_TICK_EVERY_MS = 3_600_000;

/** Résultat d'un cycle. */
export interface M2AsrTickResult {
  created: number;
  locked: number;
}

/** Processeur du cycle (fourni par l'API). */
export interface M2AsrTickProcessor {
  tick(): Promise<M2AsrTickResult>;
}

/** Options de la file. */
export interface M2AsrQueueOptions {
  processor: M2AsrTickProcessor;
  connection: ConnectionOptions;
  queueName?: string;
  everyMs?: number;
  onResult?: (r: M2AsrTickResult) => void;
  onError?: (e: unknown) => void;
}

/** File BullMQ du planificateur (concurrence 1 : un seul cycle à la fois). */
export class M2AsrQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M2AsrQueueOptions) {
    this.queue = new Queue(opts.queueName ?? M2_ASR_QUEUE, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      M2_ASR_SCHEDULER,
      { every: this.opts.everyMs ?? M2_ASR_TICK_EVERY_MS },
      { name: 'tick', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(
      this.queue.name,
      async () => {
        const r = await this.opts.processor.tick();
        this.opts.onResult?.(r);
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

  async removeSchedule(): Promise<void> {
    await this.queue.removeJobScheduler(M2_ASR_SCHEDULER);
  }
}

/** Pilote sans Redis : un cycle par appel. */
export class InlineM2AsrScheduler {
  readonly results: M2AsrTickResult[] = [];

  constructor(private readonly processor: M2AsrTickProcessor) {}

  async runOnce(): Promise<M2AsrTickResult> {
    const r = await this.processor.tick();
    this.results.push(r);
    return r;
  }
}
