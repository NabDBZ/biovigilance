/**
 * Métriques du bus d'événements : compteurs en mémoire du processus et arriéré de l'outbox.
 * L'export OpenTelemetry relève du lot M0-21 (observabilité) : il lit {@link EventBusMetrics.snapshot}
 * ou s'abonne par `onIncrement`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';

/** Compteurs du bus. */
export interface EventBusCounters {
  /** Événements écrits dans l'outbox (transactions validées ou non). */
  outboxWritten: number;
  /** Événements remis à la file (outbox → BullMQ). */
  relayed: number;
  /** Échecs de remise à la file (Redis indisponible…). */
  relayFailures: number;
  /** Livraisons traitées par un consommateur. */
  delivered: number;
  /** Livraisons ignorées : déjà traitées par ce consommateur (`processed_events`). */
  duplicatesSkipped: number;
  /** Échecs de traitement (avant reprise). */
  handlerFailures: number;
  /** Livraisons abandonnées, envoyées en lettres mortes. */
  deadLettered: number;
}

/** Métriques du bus. */
export class EventBusMetrics {
  private readonly counters: EventBusCounters = {
    outboxWritten: 0,
    relayed: 0,
    relayFailures: 0,
    delivered: 0,
    duplicatesSkipped: 0,
    handlerFailures: 0,
    deadLettered: 0,
  };

  constructor(private readonly onIncrement?: (name: keyof EventBusCounters, by: number) => void) {}

  increment(name: keyof EventBusCounters, by = 1): void {
    this.counters[name] += by;
    this.onIncrement?.(name, by);
  }

  snapshot(): Readonly<EventBusCounters> {
    return { ...this.counters };
  }
}

/** Arriéré de l'outbox : nombre d'événements non publiés et âge du plus ancien. */
export async function outboxBacklog(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<{ pending: number; oldestAgeMs: number | null }> {
  const [pending, oldest] = await Promise.all([
    prisma.eventOutbox.count({ where: { publishedAt: null } }),
    prisma.eventOutbox.findFirst({
      where: { publishedAt: null },
      orderBy: { occurredAt: 'asc' },
      select: { occurredAt: true },
    }),
  ]);
  return { pending, oldestAgeMs: oldest ? now.getTime() - oldest.occurredAt.getTime() : null };
}
