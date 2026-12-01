/**
 * Relais de l'outbox : lit les événements validés et non publiés (`published_at IS NULL`,
 * `FOR UPDATE SKIP LOCKED` : plusieurs relais peuvent tourner), crée **une tâche BullMQ par
 * abonnement** (identifiant de tâche déterministe `<eventId>__<consumer>` : pas de doublon tant
 * que la tâche existe), puis marque l'événement publié **dans la même transaction**.
 *
 * Panne : si Redis est indisponible, la remise échoue, `attempts` est incrémenté et
 * l'événement reste en attente ; si le relais tombe entre la remise et la validation,
 * l'événement est remis de nouveau au cycle suivant : livraison **au moins une fois**, les
 * doublons étant absorbés par `processed_events`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { Queue } from 'bullmq';
import type { UUID } from '@biovigil/contracts';
import type { PrismaEventBus } from './bus.js';
import type { EventBusMetrics } from './metrics.js';

/** Nom de la file des livraisons. */
export const EVENTS_QUEUE = 'biovigil-events';
/** Nom de la file des lettres mortes. */
export const EVENTS_DLQ = 'biovigil-events-dlq';

/** Données d'une tâche de livraison (aucune PII : identifiants seulement). */
export interface DeliveryJobData {
  eventId: UUID;
  consumer: string;
}

/**
 * File des livraisons d'un module consommateur (`<base>-<module>`, ex. `biovigil-events-m1`) :
 * un seul relais (travailleur) ; chaque processus consomme les files des modules qu'il héberge
 * (M0 dans le travailleur, M1 à M8 dans l'API). Les `:` sont interdits dans les noms BullMQ.
 */
export function moduleQueueName(module: string, base: string = EVENTS_QUEUE): string {
  return `${base}-${module}`;
}

/** Identifiant BullMQ d'une livraison (les `:` sont interdits par BullMQ). */
export function deliveryJobId(eventId: string, consumer: string): string {
  return `${eventId}__${consumer}`;
}

/** Options du relais. */
export interface OutboxRelayOptions {
  prisma: PrismaClient;
  bus: PrismaEventBus;
  queue: Queue<DeliveryJobData>;
  /**
   * Routage par module consommateur : chaque livraison va dans la file de son module
   * ({@link moduleQueueName}), pour les abonnements locaux **et** ceux déclarés par les
   * manifestes (servis par un autre processus). Absent : une seule file, abonnements locaux.
   */
  queueFor?: (module: string) => Queue<DeliveryJobData>;
  /** Événements par cycle (défaut 100). */
  batchSize?: number;
  /** Intervalle entre deux cycles quand l'outbox est vide, en ms (défaut 500). */
  pollIntervalMs?: number;
  metrics?: EventBusMetrics;
  now?: () => Date;
  /**
   * Point d'injection de panne pour les tests : appelé après la remise à BullMQ et avant la
   * validation du marquage `published_at`.
   */
  afterEnqueue?: (eventId: UUID) => void | Promise<void>;
}

/** Rapport d'un cycle du relais. */
export interface RelayReport {
  published: number;
  failed: number;
}

interface PendingRow {
  id: string;
  name: string;
}

/** Relais outbox → BullMQ. */
export class OutboxRelay {
  private readonly batchSize: number;
  private readonly pollIntervalMs: number;
  private readonly metrics: EventBusMetrics;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private cycle: Promise<RelayReport> | undefined;

  constructor(private readonly opts: OutboxRelayOptions) {
    this.batchSize = opts.batchSize ?? 100;
    this.pollIntervalMs = opts.pollIntervalMs ?? 500;
    this.metrics = opts.metrics ?? opts.bus.metrics;
    this.now = opts.now ?? (() => new Date());
  }

  /** Un cycle : remet au plus `batchSize` événements en attente. */
  async runOnce(): Promise<RelayReport> {
    const report: RelayReport = { published: 0, failed: 0 };
    await this.opts.prisma.$transaction(
      async (client) => {
        const rows = await client.$queryRaw<PendingRow[]>`
          SELECT "id"::text AS "id", "name" FROM "event_outbox"
          WHERE "published_at" IS NULL
          ORDER BY "occurred_at", "id"
          LIMIT ${this.batchSize}
          FOR UPDATE SKIP LOCKED`;
        for (const row of rows) {
          const eventId = row.id as UUID;
          try {
            const subs: { consumer: string; module: string; retries: number; backoffMs: number }[] =
              this.opts.queueFor
                ? this.opts.bus.routedConsumersFor(row.name)
                : this.opts.bus.subscriptionsFor(row.name).map((s) => ({
                    consumer: s.consumer,
                    module: s.consumerModule,
                    retries: s.retries,
                    backoffMs: s.backoffMs,
                  }));
            const byQueue = new Map<Queue<DeliveryJobData>, typeof subs>();
            for (const s of subs) {
              const q = this.opts.queueFor ? this.opts.queueFor(s.module) : this.opts.queue;
              byQueue.set(q, [...(byQueue.get(q) ?? []), s]);
            }
            for (const [queue, group] of byQueue) {
              await queue.addBulk(
                group.map((s) => ({
                  name: row.name,
                  data: { eventId, consumer: s.consumer },
                  opts: {
                    jobId: deliveryJobId(eventId, s.consumer),
                    attempts: s.retries + 1,
                    backoff: { type: 'exponential', delay: s.backoffMs },
                    removeOnComplete: { age: 7 * 24 * 3600 },
                    removeOnFail: { age: 30 * 24 * 3600 },
                  },
                })),
              );
            }
            await this.opts.afterEnqueue?.(eventId);
            await client.eventOutbox.update({
              where: { id: eventId },
              data: { publishedAt: this.now(), attempts: { increment: 1 } },
            });
            report.published++;
          } catch {
            // Remise échouée : l'événement reste en attente ; tentative comptée.
            report.failed++;
            this.metrics.increment('relayFailures');
            await client.eventOutbox.update({
              where: { id: eventId },
              data: { attempts: { increment: 1 } },
            });
            // Redis indisponible : inutile d'insister sur le reste du lot.
            break;
          }
        }
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    if (report.published > 0) this.metrics.increment('relayed', report.published);
    return report;
  }

  /** Démarre la boucle du relais. */
  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      if (!this.running) return;
      let report: RelayReport = { published: 0, failed: 0 };
      try {
        this.cycle = this.runOnce();
        report = await this.cycle;
      } catch {
        report = { published: 0, failed: 1 };
      } finally {
        this.cycle = undefined;
      }
      if (!this.running) return;
      // Lot plein : enchaîner ; sinon attendre (et après une panne, attendre aussi).
      const delay =
        report.failed === 0 && report.published >= this.batchSize ? 0 : this.pollIntervalMs;
      this.timer = setTimeout(() => void loop(), delay);
    };
    void loop();
  }

  /** Arrête la boucle et attend la fin du cycle en cours. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    await this.cycle?.catch(() => undefined);
  }
}
