/**
 * Bus d'événements du travailleur (M0-20) : relais de l'outbox et répartiteur BullMQ, assemblés
 * par `createEventsRuntime`. Les modules enregistrent leurs consommateurs sur `runtime.bus`
 * (`bus.forModule('<m>').subscribe(...)`) avant `start()`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { BiovigilModuleManifest } from '@biovigil/contracts';
import { createEventsRuntime, type EventsRuntime } from '@biovigil/events';

/** Options du bus du travailleur. */
export interface OutboxOptions {
  prisma: PrismaClient;
  manifests: readonly BiovigilModuleManifest[];
  redisUrl: string;
  queueName?: string;
  deadLetterQueueName?: string;
  pollIntervalMs?: number;
}

/** Crée le bus (non démarré). */
export function createOutbox(opts: OutboxOptions): EventsRuntime {
  return createEventsRuntime({
    prisma: opts.prisma,
    manifests: opts.manifests,
    redisUrl: opts.redisUrl,
    // Relais unique (décision 2026-11-29b) : une file par module consommateur ; le travailleur
    // ne consomme que celle de M0, l'API celles des modules métier.
    routeByModule: true,
    consumeModules: ['m0'],
    ...(opts.queueName ? { queueName: opts.queueName } : {}),
    ...(opts.deadLetterQueueName ? { deadLetterQueueName: opts.deadLetterQueueName } : {}),
    ...(opts.pollIntervalMs ? { pollIntervalMs: opts.pollIntervalMs } : {}),
  });
}
