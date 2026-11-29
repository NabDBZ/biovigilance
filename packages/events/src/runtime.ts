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
import {
  EVENTS_DLQ,
  EVENTS_QUEUE,
  OutboxRelay,
  moduleQueueName,
  type DeliveryJobData,
} from './relay.js';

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
  /**
   * Routage par module consommateur (relais unique) : une file `<queueName>-<module>` par
   * module ; ce processus ne consomme que les files de `consumeModules` (défaut : `['m0']`).
   */
  routeByModule?: boolean;
  consumeModules?: readonly string[];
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
  const base = opts.queueName ?? EVENTS_QUEUE;
  const queue = new Queue<DeliveryJobData>(base, { connection });
  const moduleQueues = new Map<string, Queue<DeliveryJobData>>();
  const queueFor = (module: string) => {
    let q = moduleQueues.get(module);
    if (!q) {
      q = new Queue<DeliveryJobData>(moduleQueueName(module, base), { connection });
      moduleQueues.set(module, q);
    }
    return q;
  };
  const relay = new OutboxRelay({
    prisma: opts.prisma,
    bus,
    queue,
    metrics,
    ...(opts.routeByModule ? { queueFor } : {}),
    ...(opts.batchSize ? { batchSize: opts.batchSize } : {}),
    ...(opts.pollIntervalMs ? { pollIntervalMs: opts.pollIntervalMs } : {}),
  });
  const dispatcherFor = (queueName: string) =>
    new EventDispatcher({
      bus,
      connection,
      queueName,
      deadLetterQueueName: opts.deadLetterQueueName ?? EVENTS_DLQ,
      metrics,
      autorun: false,
      ...(opts.routeByModule ? { skipUnknownConsumers: true } : {}),
      ...(opts.concurrency ? { concurrency: opts.concurrency } : {}),
    });
  const dispatchers = opts.routeByModule
    ? (opts.consumeModules ?? ['m0']).map((m) => dispatcherFor(moduleQueueName(m, base)))
    : [dispatcherFor(base)];
  const dispatcher = dispatchers[0] as EventDispatcher;
  return {
    bus,
    queue,
    relay,
    dispatcher,
    metrics,
    start() {
      relay.start();
      for (const d of dispatchers) d.run();
    },
    async close() {
      await relay.stop();
      for (const d of dispatchers) await d.close();
      await queue.close();
      for (const q of moduleQueues.values()) await q.close();
    },
  };
}

/** Options des consommateurs d'un processus sans relais (API : modules métier). */
export interface ModuleConsumersOptions {
  bus: PrismaEventBus;
  connection: ConnectionOptions;
  /** Modules dont ce processus consomme la file (ex. `['m1', 'm6']`). */
  modules: readonly string[];
  queueName?: string;
  deadLetterQueueName?: string;
  concurrency?: number;
}

/** Consommateurs de modules (aucun relais : le relais unique tourne dans le travailleur). */
export interface ModuleConsumers {
  dispatchers: EventDispatcher[];
  start(): void;
  close(): Promise<void>;
}

/** Crée les répartiteurs des files `<queueName>-<module>` des modules hébergés. */
export function createModuleConsumers(opts: ModuleConsumersOptions): ModuleConsumers {
  const base = opts.queueName ?? EVENTS_QUEUE;
  const dispatchers = [...new Set(opts.modules)].map(
    (m) =>
      new EventDispatcher({
        bus: opts.bus,
        connection: opts.connection,
        queueName: moduleQueueName(m, base),
        deadLetterQueueName: opts.deadLetterQueueName ?? EVENTS_DLQ,
        autorun: false,
        skipUnknownConsumers: true,
        ...(opts.concurrency ? { concurrency: opts.concurrency } : {}),
      }),
  );
  return {
    dispatchers,
    start() {
      for (const d of dispatchers) d.run();
    },
    async close() {
      for (const d of dispatchers) await d.close();
    },
  };
}
