/**
 * File d'envoi de M6 (lot M6-12 ; `M6_soumissions.md` §3.3, REQ-M6-010, REQ-M6-011) : BullMQ.
 *
 * - une tâche `dispatch` par (transmission, tentative) — identifiant idempotent
 *   (`transmissionJobId`) : une même tentative n'est jamais traitée deux fois ;
 * - un balayage périodique (`sweep`, chaque minute) remet en file les transmissions `queued`
 *   (la plus ancienne par dossier : une seule en vol par dossier) et les reprises dues ;
 * - une erreur de transport avant réception est reprise au plus 3 fois avec un délai
 *   exponentiel (`retryDelayMs`) ; jamais après le MDN (le processeur ne propose aucune reprise
 *   passé `sent_awaiting_mdn`).
 *
 * La machine à états vit dans l'API (`TransmissionService`, interface
 * `M6TransmissionProcessor` de `@biovigil/gateway`) ; ce module ne fait qu'ordonnancer.
 * `InlineM6Dispatcher` rejoue la même logique sans Redis (tests, démonstration).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { Clock } from '@biovigil/contracts';
import {
  M6_TRANSMISSION_QUEUE,
  transmissionJobId,
  type M6DispatchOutcome,
  type M6TransmissionProcessor,
} from '@biovigil/gateway';

/** Intervalle par défaut du balayage. */
export const M6_SWEEP_EVERY_MS = 60_000;
/** Identifiant de la tâche répétée de balayage. */
export const M6_SWEEP_SCHEDULER = 'm6-transmissions-sweep';

/** Délai avant une reprise due (0 si déjà due). */
function delayUntil(clock: Clock, iso: string | undefined): number {
  if (!iso) return 0;
  return Math.max(0, Date.parse(iso) - clock.now().getTime());
}

/** Options de la file. */
export interface M6TransmissionQueueOptions {
  processor: M6TransmissionProcessor;
  connection: ConnectionOptions;
  queueName?: string;
  sweepEveryMs?: number;
  clock?: Clock;
  onOutcome?: (outcome: M6DispatchOutcome) => void;
  onError?: (error: unknown) => void;
}

interface DispatchJob {
  transmissionId: string;
  attempt: number;
}

/** File BullMQ des transmissions + consommateur. */
export class M6TransmissionQueue {
  readonly queue: Queue;
  private worker?: Worker;
  private readonly clock: Clock;

  constructor(private readonly opts: M6TransmissionQueueOptions) {
    this.clock = opts.clock ?? { now: () => new Date() };
    this.queue = new Queue(opts.queueName ?? M6_TRANSMISSION_QUEUE, {
      connection: opts.connection,
    });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  /** Met une tentative en file (idempotent). */
  async enqueue(transmissionId: string, attempt = 1, delayMs = 0): Promise<void> {
    await this.queue.add('dispatch', { transmissionId, attempt } satisfies DispatchJob, {
      jobId: transmissionJobId(transmissionId, attempt),
      delay: delayMs,
      // Retirée dès la fin : l'identifiant ne déduplique que les tentatives en attente ; le
      // processeur est lui-même idempotent (état de la transmission).
      removeOnComplete: true,
      removeOnFail: 1000,
    });
  }

  /** Balayage : remet en file les transmissions à traiter. */
  async sweep(): Promise<number> {
    const candidates = await this.opts.processor.listDispatchable();
    for (const c of candidates) {
      await this.enqueue(c.transmissionId, c.attempt, delayUntil(this.clock, c.nextRetryAt));
    }
    return candidates.length;
  }

  private async process(job: Job): Promise<M6DispatchOutcome | number> {
    if (job.name === 'sweep') return this.sweep();
    const { transmissionId } = job.data as DispatchJob;
    const outcome = await this.opts.processor.dispatch(transmissionId);
    this.opts.onOutcome?.(outcome);
    if (outcome.kind === 'retry') {
      await this.enqueue(
        transmissionId,
        outcome.attempt,
        delayUntil(this.clock, outcome.nextRetryAt),
      );
    }
    return outcome;
  }

  /** Enregistre le balayage répété et démarre le consommateur (concurrence 1 : ordre par dossier). */
  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      M6_SWEEP_SCHEDULER,
      { every: this.opts.sweepEveryMs ?? M6_SWEEP_EVERY_MS },
      { name: 'sweep', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(this.queue.name, (job) => this.process(job), {
      connection: this.opts.connection,
      concurrency: 1,
    });
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.worker.waitUntilReady();
  }

  /** Arrête le consommateur et ferme la file. */
  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }

  /** Supprime la tâche répétée (désinstallation, tests). */
  async removeSchedule(): Promise<void> {
    await this.queue.removeJobScheduler(M6_SWEEP_SCHEDULER);
  }
}

/**
 * Pilote sans Redis : traite les transmissions à traiter jusqu'à épuisement (une passe par
 * appel ; les reprises non encore dues restent en attente). Même logique que la file BullMQ.
 */
export class InlineM6Dispatcher {
  readonly outcomes: M6DispatchOutcome[] = [];

  constructor(
    private readonly processor: M6TransmissionProcessor,
    private readonly clock: Clock = { now: () => new Date() },
  ) {}

  /** Une passe : traite chaque candidat dû ; renvoie les résultats de la passe. */
  async drain(): Promise<M6DispatchOutcome[]> {
    const pass: M6DispatchOutcome[] = [];
    for (const c of await this.processor.listDispatchable()) {
      if (delayUntil(this.clock, c.nextRetryAt) > 0) continue;
      const outcome = await this.processor.dispatch(c.transmissionId);
      pass.push(outcome);
      this.outcomes.push(outcome);
    }
    return pass;
  }
}
