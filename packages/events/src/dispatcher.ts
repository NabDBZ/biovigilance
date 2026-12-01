/**
 * Répartiteur BullMQ : consomme la file des livraisons et appelle
 * {@link PrismaEventBus.deliver} (idempotent). Reprises selon l'abonnement (`retries`,
 * `backoffMs` exponentiel) ; à la dernière tentative, ou pour une erreur non récupérable, la
 * livraison est copiée dans la file des **lettres mortes** avec un code d'erreur seulement.
 *
 * Le message d'erreur d'un consommateur n'est jamais stocké dans Redis (il pourrait contenir
 * une PII) : la tâche échoue avec le code de l'erreur.
 *
 * @packageDocumentation
 */
import { Queue, UnrecoverableError, Worker, type ConnectionOptions, type Job } from 'bullmq';
import { isBiovigilError } from '@biovigil/contracts';
import { PermanentDeliveryError, type DeliveryOutcome, type PrismaEventBus } from './bus.js';
import type { EventBusMetrics } from './metrics.js';
import { EVENTS_DLQ, EVENTS_QUEUE, type DeliveryJobData } from './relay.js';

/** Lettre morte (aucune PII : identifiants et code d'erreur). */
export interface DeadLetterData extends DeliveryJobData {
  eventName: string;
  attempts: number;
  errorCode: string;
  failedAt: string;
}

/** Options du répartiteur. */
export interface EventDispatcherOptions {
  bus: PrismaEventBus;
  connection: ConnectionOptions;
  queueName?: string;
  deadLetterQueueName?: string;
  /** Livraisons simultanées (défaut 4). */
  concurrency?: number;
  metrics?: EventBusMetrics;
  /**
   * Livraison routée par module : un consommateur déclaré mais non implémenté dans ce processus
   * (`SUBSCRIPTION_NOT_FOUND`) est ignoré sans lettre morte (défaut : non).
   */
  skipUnknownConsumers?: boolean;
  /** Démarrer immédiatement (défaut : oui). */
  autorun?: boolean;
}

/** Code d'une erreur, sans son message. */
export function errorCodeOf(error: unknown): string {
  if (isBiovigilError(error)) return error.code;
  if (error instanceof PermanentDeliveryError) return error.code;
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(code)) return code;
  }
  if (error instanceof Error && /^[A-Za-z]{1,64}$/.test(error.name)) return error.name;
  return 'UNKNOWN';
}

/** Répartiteur des livraisons. */
export class EventDispatcher {
  readonly worker: Worker<DeliveryJobData, DeliveryOutcome>;
  readonly deadLetters: Queue<DeadLetterData>;
  private readonly metrics: EventBusMetrics;

  constructor(private readonly opts: EventDispatcherOptions) {
    this.metrics = opts.metrics ?? opts.bus.metrics;
    this.deadLetters = new Queue<DeadLetterData>(opts.deadLetterQueueName ?? EVENTS_DLQ, {
      connection: opts.connection,
    });
    this.worker = new Worker<DeliveryJobData, DeliveryOutcome>(
      opts.queueName ?? EVENTS_QUEUE,
      (job) => this.process(job),
      {
        connection: opts.connection,
        concurrency: opts.concurrency ?? 4,
        autorun: opts.autorun ?? true,
      },
    );
  }

  private async process(job: Job<DeliveryJobData, DeliveryOutcome>): Promise<DeliveryOutcome> {
    try {
      return await this.opts.bus.deliver(job.data.eventId, job.data.consumer);
    } catch (error) {
      if (
        this.opts.skipUnknownConsumers &&
        error instanceof PermanentDeliveryError &&
        error.code === 'SUBSCRIPTION_NOT_FOUND'
      ) {
        return 'duplicate';
      }
      this.metrics.increment('handlerFailures');
      const code = errorCodeOf(error);
      const permanent = error instanceof PermanentDeliveryError;
      const attempts = job.opts.attempts ?? 1;
      if (permanent || job.attemptsMade + 1 >= attempts) {
        await this.deadLetters.add(
          'dead_letter',
          {
            eventId: job.data.eventId,
            consumer: job.data.consumer,
            eventName: job.name,
            attempts: job.attemptsMade + 1,
            errorCode: code,
            failedAt: new Date().toISOString(),
          },
          { jobId: job.id ?? `${job.data.eventId}__${job.data.consumer}`, removeOnComplete: false },
        );
        this.metrics.increment('deadLettered');
      }
      if (permanent) throw new UnrecoverableError(code);
      throw new Error(code);
    }
  }

  /** Démarre le répartiteur (si `autorun: false`). */
  run(): void {
    void this.worker.run();
  }

  /** Arrête le répartiteur après les livraisons en cours. */
  async close(): Promise<void> {
    await this.worker.close();
    await this.deadLetters.close();
  }
}
