/**
 * Bus d'événements avec **outbox transactionnelle** (M0 §7.1.11, §5.2 `event_outbox`,
 * `processed_events` ; registre 04 §3.2).
 *
 * - `publish` valide l'événement puis l'insère dans `event_outbox` **avec le client de la
 *   transaction métier** (`ctx.tx`) : l'événement n'existe que si la transaction est validée.
 * - Le relais ({@link OutboxRelay}) remet les événements validés à BullMQ ; le répartiteur
 *   ({@link EventDispatcher}) appelle {@link PrismaEventBus.deliver} : livraison **au moins
 *   une fois**.
 * - `deliver` est **idempotent** : l'insertion de `processed_events(consumer, event_id)` et le
 *   traitement du consommateur partagent une transaction ; une deuxième livraison du même
 *   événement au même consommateur est ignorée (`duplicate`). Si le traitement échoue, la
 *   ligne est annulée avec lui et la reprise retraite l'événement.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  parseEventEnvelope,
  type Actor,
  type BiovigilModuleManifest,
  type EventBus,
  type EventDef,
  type EventEnvelope,
  type ModuleCode,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { EventBusMetrics } from './metrics.js';
import { ManifestIndex, assertRegisteredEvent, assertSubscribable } from './validation.js';

/** Identifiant de l'acteur `system` (livraisons du bus). */
export const SYSTEM_ACTOR_ID = '00000000-0000-7000-8000-000000000001' as UUID;

/** Reprises par défaut d'un abonnement (soit 4 tentatives). */
export const DEFAULT_RETRIES = 3;
/** Délai initial par défaut entre deux tentatives (croissance exponentielle), en ms. */
export const DEFAULT_BACKOFF_MS = 1_000;

type Handler = (
  evt: EventEnvelope<string, unknown>,
  ctx: RequestContext & { tx: TxClient },
) => Promise<void>;

/** Abonnement enregistré. */
export interface Subscription {
  consumer: string;
  consumerModule: ModuleCode;
  def: EventDef<unknown>;
  handler: Handler;
  retries: number;
  backoffMs: number;
}

/** Résultat d'une livraison. */
export type DeliveryOutcome = 'delivered' | 'duplicate';

/** Options du bus. */
export interface PrismaEventBusOptions {
  prisma: PrismaClient;
  /** Manifestes des modules chargés : leurs abonnements déclarés font foi. */
  manifests: readonly BiovigilModuleManifest[];
  metrics?: EventBusMetrics;
  /** Horloge (tests) ; défaut : horloge système. */
  now?: () => Date;
  /** Délai maximal d'une transaction de livraison, en ms (défaut 30 s). */
  deliveryTimeoutMs?: number;
}

/** Erreur de livraison non récupérable (enveloppe invalide, abonnement inconnu). */
export class PermanentDeliveryError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'PermanentDeliveryError';
  }
}

/** Acteur `system` des livraisons. */
export function systemActor(): Actor {
  return { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() };
}

function tx(client: TxClient): Prisma.TransactionClient {
  return client as unknown as Prisma.TransactionClient;
}

/** Bus d'événements PostgreSQL + BullMQ. */
export class PrismaEventBus implements EventBus {
  readonly metrics: EventBusMetrics;
  private readonly prisma: PrismaClient;
  private readonly manifests: ManifestIndex;
  private readonly now: () => Date;
  private readonly deliveryTimeoutMs: number;
  private readonly subscriptions: Subscription[] = [];

  constructor(opts: PrismaEventBusOptions) {
    this.prisma = opts.prisma;
    this.manifests = new ManifestIndex(opts.manifests);
    this.metrics = opts.metrics ?? new EventBusMetrics();
    this.now = opts.now ?? (() => new Date());
    this.deliveryTimeoutMs = opts.deliveryTimeoutMs ?? 30_000;
  }

  async publish<T>(
    ctx: RequestContext & { tx: TxClient },
    def: EventDef<T>,
    payload: T,
  ): Promise<{ eventId: UUID }> {
    if (!ctx?.tx) throw new BiovigilError('INVALID_STATE', 'errors.events.transaction_required');
    const d = def as EventDef<unknown>;
    assertRegisteredEvent(d);
    if (!this.manifests.emitterDeclares(d)) {
      throw new BiovigilError('VALIDATION', 'errors.events.not_in_emitter_manifest', {
        event: def.name,
        owner: def.owner,
      });
    }
    const occurredAt = this.now();
    const correlationId = ctx.correlationId;
    // Validation de l'enveloppe complète par le schéma du contrat (identifiant provisoire).
    try {
      parseEventEnvelope(d, {
        id: SYSTEM_ACTOR_ID,
        name: def.name,
        schemaVersion: def.schemaVersion,
        occurredAt: occurredAt.toISOString(),
        actor: { kind: ctx.actor.kind, id: ctx.actor.id },
        correlationId,
        payload,
      });
    } catch (error) {
      const issues =
        (error as { issues?: { path: (string | number)[]; code: string }[] }).issues ?? [];
      // Chemins et codes seulement : la valeur refusée pourrait être une PII.
      throw new BiovigilError('VALIDATION', 'errors.events.invalid_payload', {
        event: def.name,
        issues: issues.map((i) => `${i.path.join('.')}:${i.code}`),
      });
    }
    const row = await tx(ctx.tx).eventOutbox.create({
      data: {
        name: def.name,
        schemaVersion: def.schemaVersion,
        payload: payload as Prisma.InputJsonValue,
        actorId: ctx.actor.id,
        actorKind: ctx.actor.kind,
        correlationId,
        occurredAt,
      },
      select: { id: true },
    });
    this.metrics.increment('outboxWritten');
    return { eventId: row.id as UUID };
  }

  subscribe<T>(
    consumer: string,
    def: EventDef<T>,
    handler: (
      evt: EventEnvelope<string, T>,
      ctx: RequestContext & { tx: TxClient },
    ) => Promise<void>,
    opts: { retries?: number; backoffMs?: number } = {},
  ): void {
    const d = def as EventDef<unknown>;
    const consumerModule = assertSubscribable(consumer, d, this.manifests);
    if (this.subscriptions.some((s) => s.consumer === consumer && s.def.name === def.name)) {
      throw new BiovigilError('CONFLICT', 'errors.events.duplicate_subscription', {
        consumer,
        event: def.name,
      });
    }
    this.subscriptions.push({
      consumer,
      consumerModule,
      def: d,
      handler: handler as Handler,
      retries: Math.max(0, Math.floor(opts.retries ?? DEFAULT_RETRIES)),
      backoffMs: Math.max(0, Math.floor(opts.backoffMs ?? DEFAULT_BACKOFF_MS)),
    });
  }

  /**
   * Vue du bus limitée à un module : refuse de publier hors des préfixes du module et de
   * s'abonner sous le nom d'un autre module.
   */
  forModule(module: ModuleCode): EventBus {
    return {
      publish: async (ctx, def, payload) => {
        if (def.owner !== module) {
          throw new BiovigilError('FORBIDDEN', 'errors.events.foreign_prefix', {
            event: def.name,
            module,
          });
        }
        return this.publish(ctx, def, payload);
      },
      subscribe: (consumer, def, handler, opts) => {
        if (!consumer.startsWith(`${module}.`)) {
          throw new BiovigilError('VALIDATION', 'errors.events.consumer_name', { consumer });
        }
        this.subscribe(consumer, def, handler, opts);
      },
    };
  }

  /**
   * Consommateurs à servir pour un événement quand les livraisons sont routées par module : les
   * abonnements de ce processus et ceux **déclarés** par les manifestes chargés (servis par un autre
   * processus, ex. l'API pour les modules métier). Module = préfixe du consommateur.
   */
  routedConsumersFor(
    eventName: string,
  ): { consumer: string; module: ModuleCode; retries: number; backoffMs: number }[] {
    const out = new Map<
      string,
      { consumer: string; module: ModuleCode; retries: number; backoffMs: number }
    >();
    for (const d of this.manifests.subscribersOf(eventName)) {
      out.set(d.consumer, {
        consumer: d.consumer,
        module: d.consumer.split('.')[0] as ModuleCode,
        retries: DEFAULT_RETRIES,
        backoffMs: DEFAULT_BACKOFF_MS,
      });
    }
    for (const s of this.subscriptionsFor(eventName)) {
      out.set(s.consumer, {
        consumer: s.consumer,
        module: s.consumerModule,
        retries: s.retries,
        backoffMs: s.backoffMs,
      });
    }
    return [...out.values()];
  }

  /** Abonnements d'un événement (répartition par le relais). */
  subscriptionsFor(eventName: string): readonly Subscription[] {
    return this.subscriptions.filter((s) => s.def.name === eventName);
  }

  /** Enveloppe d'un événement de l'outbox. */
  async envelope(eventId: UUID): Promise<EventEnvelope<string, unknown> | null> {
    const row = await this.prisma.eventOutbox.findUnique({ where: { id: eventId } });
    if (!row) return null;
    return {
      id: row.id as UUID,
      name: row.name,
      schemaVersion: row.schemaVersion,
      occurredAt: row.occurredAt.toISOString(),
      // `actor_kind` (contrats 0.3.0, demande 2026-11-28-m0-outbox-actor-kind) : l'acteur est
      // reconstitué ; un événement écrit avant la colonne est livré sans acteur.
      ...(row.actorId && row.actorKind
        ? { actor: { kind: row.actorKind, id: row.actorId as UUID } }
        : {}),
      correlationId: row.correlationId,
      payload: row.payload,
    };
  }

  /**
   * Livre un événement à un consommateur, une seule fois : `processed_events` et le
   * traitement partagent la transaction. Lève {@link PermanentDeliveryError} si l'événement
   * ou l'abonnement est inconnu ou si l'enveloppe ne respecte pas le schéma du contrat.
   */
  async deliver(eventId: UUID, consumer: string): Promise<DeliveryOutcome> {
    const envelope = await this.envelope(eventId);
    if (!envelope) throw new PermanentDeliveryError('EVENT_NOT_FOUND');
    const sub = this.subscriptions.find(
      (s) => s.consumer === consumer && s.def.name === envelope.name,
    );
    if (!sub) throw new PermanentDeliveryError('SUBSCRIPTION_NOT_FOUND');
    let evt: EventEnvelope<string, unknown>;
    try {
      evt = parseEventEnvelope(sub.def, envelope);
    } catch {
      throw new PermanentDeliveryError('INVALID_ENVELOPE');
    }
    const outcome = await this.prisma.$transaction(
      async (client) => {
        const inserted = await client.$executeRaw`
          INSERT INTO "processed_events" ("consumer", "event_id", "processed_at")
          VALUES (${consumer}, ${eventId}::uuid, ${this.now()})
          ON CONFLICT ("consumer", "event_id") DO NOTHING`;
        if (inserted === 0) return 'duplicate' as const;
        await sub.handler(evt, {
          actor: systemActor(),
          locale: 'fr',
          correlationId: envelope.correlationId,
          tx: client as unknown as TxClient,
        });
        return 'delivered' as const;
      },
      { timeout: this.deliveryTimeoutMs, maxWait: this.deliveryTimeoutMs },
    );
    this.metrics.increment(outcome === 'delivered' ? 'delivered' : 'duplicatesSkipped');
    return outcome;
  }
}
