/**
 * Assemblage du bus pour `apps/worker` (`src/m0-core/outbox`) : bus, file, relais et
 * répartiteur partageant une connexion Redis.
 *
 * ```ts
 * const runtime = createEventsRuntime({ prisma, manifests, redisUrl: env.REDIS_URL });
 * registerSubscriptions(runtime.bus); // modules : bus.forModule('m1').subscribe(...)
 * runtime.start();
 * // arrêt : await runtime.close();
 * ```
 *
 * Côté `apps/api`, seul {@link PrismaEventBus} est utile (publication dans l'outbox).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import { Queue, type ConnectionOptions } from 'bullmq';
import type { BiovigilModuleManifest } from '@biovigil/contracts';
import { PrismaEventBus } from './bus.js';
import { EventDispatcher } from './dispatcher.js';
import { EventBusMetrics, type EventBusCounters } from './metrics.js';
import { EVENTS_DLQ, EVENTS_QUEUE, OutboxRelay, type DeliveryJobData } from './relay.js';

/** Options de {@link createEventsRuntime}. */
export interface EventsRuntimeOptions {
  prisma: PrismaClient;
  manifests: readonly BiovigilModuleManifest[];
  /** URL Redis (`REDIS_URL`) ou options de connexion. */
  redisUrl?: string;
  connection?: ConnectionOptions;
  queueName?: string;
  deadLetterQueueName?: string;
  pollIntervalMs?: number;
  batchSize?: number;
  concurrency?: number;
  onMetric?: (name: keyof EventBusCounters, by: number) => void;
}

/** Bus, relais et répartiteur assemblés. */
export interface EventsRuntime {
  bus: PrismaEventBus;
  queue: Queue<DeliveryJobData>;
  relay: OutboxRelay;
  dispatcher: EventDispatcher;
  metrics: EventBusMetrics;
  start(): void;
  close(): Promise<void>;
}

/** Options de connexion BullMQ d'une URL Redis (`redis://[:mot de passe@]hôte:port[/base]`). */
export function connectionFromUrl(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.pathname.length > 1 ? { db: Number(u.pathname.slice(1)) } : {}),
    ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    // Échec rapide quand Redis est indisponible : l'événement reste dans l'outbox.
    enableOfflineQueue: false,
    maxRetriesPerRequest: null,
  };
}

/** Assemble le bus d'événements. */
export function createEventsRuntime(opts: EventsRuntimeOptions): EventsRuntime {
  const connection =
    opts.connection ?? (opts.redisUrl ? connectionFromUrl(opts.redisUrl) : undefined);
  if (!connection) throw new Error('bus d’événements : REDIS_URL manquant');
  const metrics = new EventBusMetrics(opts.onMetric);
  const bus = new PrismaEventBus({ prisma: opts.prisma, manifests: opts.manifests, metrics });
  const queue = new Queue<DeliveryJobData>(opts.queueName ?? EVENTS_QUEUE, { connection });
  const relay = new OutboxRelay({
    prisma: opts.prisma,
    bus,
    queue,
    metrics,
    ...(opts.batchSize ? { batchSize: opts.batchSize } : {}),
    ...(opts.pollIntervalMs ? { pollIntervalMs: opts.pollIntervalMs } : {}),
  });
  const dispatcher = new EventDispatcher({
    bus,
    connection,
    queueName: opts.queueName ?? EVENTS_QUEUE,
    deadLetterQueueName: opts.deadLetterQueueName ?? EVENTS_DLQ,
    metrics,
    autorun: false,
    ...(opts.concurrency ? { concurrency: opts.concurrency } : {}),
  });
  return {
    bus,
    queue,
    relay,
    dispatcher,
    metrics,
    start() {
      relay.start();
      dispatcher.run();
    },
    async close() {
      await relay.stop();
      await dispatcher.close();
      await queue.close();
    },
  };
}
