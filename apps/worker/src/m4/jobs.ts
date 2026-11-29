/**
 * Tâches planifiées de M4 (BullMQ) : une file `m4-jobs`, une tâche répétée par traitement
 * (relances des destinataires de rappel, prévision des pénuries, rapport mensuel RSD…). La logique
 * métier vit dans l'API (services de M4) derrière un port {@link M4JobProcessor} ; ce module ne
 * fait qu'ordonnancer. {@link InlineM4JobRunner} rejoue les mêmes tâches sans Redis (tests,
 * démonstration).
 *
 * Aucun envoi réel : les avis et relances produits par les tâches passent par M6 (mode paquet) ou
 * par les tâches de M0 (`m4.destinations.real_send_enabled = false`).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';

/** File BullMQ des tâches de M4. */
export const M4_JOBS_QUEUE = 'm4-jobs';

/** Traitement d'une tâche (port vers les services de M4). */
export interface M4JobProcessor {
  /** Exécute la tâche ; rend un compte rendu sans PII. */
  run(now: Date): Promise<Record<string, number>>;
}

/** Définition d'une tâche répétée de M4. */
export interface M4JobDef {
  /** Nom stable (identifiant du planificateur). */
  name: string;
  /** Intervalle (ms) ou expression cron (fuseau America/Toronto). */
  every?: number;
  cron?: string;
  processor: M4JobProcessor;
}

/** Options de la file. */
export interface M4JobsOptions {
  jobs: readonly M4JobDef[];
  connection: ConnectionOptions;
  queueName?: string;
  onReport?: (name: string, report: Record<string, number>) => void;
  onError?: (error: unknown) => void;
}

/** File et consommateur des tâches de M4. */
export class M4JobsQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M4JobsOptions) {
    this.queue = new Queue(opts.queueName ?? M4_JOBS_QUEUE, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  private async process(job: Job): Promise<Record<string, number>> {
    const def = this.opts.jobs.find((j) => j.name === job.name);
    if (!def) return {};
    const report = await def.processor.run(new Date());
    this.opts.onReport?.(job.name, report);
    return report;
  }

  /** Enregistre les tâches répétées et démarre le consommateur (concurrence 1). */
  async start(): Promise<void> {
    for (const def of this.opts.jobs) {
      await this.queue.upsertJobScheduler(
        `m4-${def.name}`,
        def.cron ? { pattern: def.cron, tz: 'America/Toronto' } : { every: def.every ?? 3_600_000 },
        { name: def.name, opts: { removeOnComplete: 100, removeOnFail: 100 } },
      );
    }
    this.worker = new Worker(this.queue.name, (job) => this.process(job), {
      connection: this.opts.connection,
      concurrency: 1,
    });
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.worker.waitUntilReady();
  }

  /** Exécute une tâche tout de suite (même traitement que la tâche répétée). */
  async runNow(name: string): Promise<void> {
    await this.queue.add(name, {}, { removeOnComplete: true, removeOnFail: 100 });
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }

  /** Supprime les tâches répétées (désinstallation, tests). */
  async removeSchedules(): Promise<void> {
    for (const def of this.opts.jobs) await this.queue.removeJobScheduler(`m4-${def.name}`);
  }
}

/** Pilote sans Redis : exécute chaque tâche une fois. */
export class InlineM4JobRunner {
  readonly reports: { name: string; report: Record<string, number> }[] = [];

  constructor(private readonly jobs: readonly M4JobDef[]) {}

  async runAll(now = new Date()): Promise<void> {
    for (const def of this.jobs) {
      this.reports.push({ name: def.name, report: await def.processor.run(now) });
    }
  }
}
