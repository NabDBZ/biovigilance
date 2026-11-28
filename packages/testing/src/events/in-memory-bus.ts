/**
 * Simulacre de `EventBus` (M0 §7.1.11 ; registre 04 §3) avec **outbox simulée** :
 * - `publish` valide l'événement (inscrit au registre 04 §3.3, préfixe du module émetteur,
 *   charge utile stricte et sans PII selon le schéma Zod du contrat) et l'écrit dans l'outbox,
 *   dans la transaction : il n'est livrable qu'après validation, et disparaît en cas d'annulation ;
 * - `subscribe` exige un consommateur `<module>.<usage>` déclaré au registre pour cet événement ;
 * - la livraison (`drain`) est explicite par défaut (tests déterministes), au moins une fois,
 *   idempotente par `(consumer, eventId)` (`ProcessedEvent`), avec reprises et lettres mortes.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  eventSubscriptionDefSchema,
  findRegisteredEvent,
  inspectEventPayloadSchema,
  moduleOfEventName,
  parseEventEnvelope,
  type EventBus,
  type EventDef,
  type EventEnvelope,
  type ModuleCode,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { ZodTypeAny } from 'zod';
import type { FakeClock } from '../core/clock.js';
import { systemActor } from '../core/context.js';
import { uuidv7 } from '../core/ids.js';
import type { InMemoryTransactions } from '../core/transactions.js';

type Handler = (
  evt: EventEnvelope<string, unknown>,
  ctx: RequestContext & { tx: TxClient },
) => Promise<void>;

interface Subscription {
  consumer: string;
  def: EventDef<unknown>;
  handler: Handler;
  retries: number;
}

/** Ligne de l'outbox simulée. */
export interface OutboxEntry {
  envelope: EventEnvelope<string, unknown>;
  status: 'pending' | 'committed';
}

/** Lettre morte : livraison abandonnée après les reprises. */
export interface DeadLetter {
  consumer: string;
  eventId: UUID;
  eventName: string;
  attempts: number;
  /** Code d'erreur seulement (jamais le message : il pourrait contenir une PII). */
  errorCode: string;
}

/** Rapport d'une livraison. */
export interface DrainReport {
  delivered: number;
  skippedAlreadyProcessed: number;
  failed: number;
}

/** Options du bus simulé. */
export interface InMemoryEventBusOptions {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  /** `manual` (défaut) : livraison par `drain()` ; `auto` : livraison après chaque validation. */
  delivery?: 'manual' | 'auto';
  /** Exiger que le consommateur figure au registre 04 §3.3 (défaut : oui). */
  strictSubscriptions?: boolean;
}

function codeOf(error: unknown): string {
  if (error instanceof BiovigilError) return error.code;
  if (error instanceof Error) return error.name;
  return 'UNKNOWN';
}

/** Simulacre du bus d'événements. */
export class InMemoryEventBus implements EventBus {
  private readonly outbox: OutboxEntry[] = [];
  private readonly subscriptions: Subscription[] = [];
  private readonly processed = new Set<string>();
  private readonly dead: DeadLetter[] = [];
  private draining: Promise<DrainReport> | undefined;

  constructor(private readonly opts: InMemoryEventBusOptions) {}

  /** Contrôles communs à `publish` et `subscribe` : inscription et propriété du préfixe. */
  private assertRegistered(def: EventDef<unknown>): void {
    const registered = findRegisteredEvent(def.name);
    if (!registered) {
      throw new BiovigilError('VALIDATION', 'errors.events.unregistered', { event: def.name });
    }
    const prefixOwner = moduleOfEventName(def.name);
    if (prefixOwner !== def.owner || registered.emitter !== def.owner) {
      throw new BiovigilError('VALIDATION', 'errors.events.prefix_owner', {
        event: def.name,
        owner: def.owner,
        prefixOwner: prefixOwner ?? null,
      });
    }
    const issues = inspectEventPayloadSchema(def.payload as unknown as ZodTypeAny);
    if (issues.length > 0) {
      throw new BiovigilError('VALIDATION', 'errors.events.payload_schema', {
        event: def.name,
        paths: issues.map((i) => `${i.path}:${i.problem}`),
      });
    }
  }

  async publish<T>(
    ctx: RequestContext & { tx: TxClient },
    def: EventDef<T>,
    payload: T,
  ): Promise<{ eventId: UUID }> {
    if (!ctx?.tx) throw new BiovigilError('INVALID_STATE', 'errors.events.transaction_required');
    this.assertRegistered(def as EventDef<unknown>);
    const raw = {
      id: uuidv7(this.opts.clock.now()),
      name: def.name,
      schemaVersion: def.schemaVersion,
      occurredAt: this.opts.clock.nowIso(),
      actor: { kind: ctx.actor.kind, id: ctx.actor.id },
      correlationId: ctx.correlationId,
      payload,
    };
    let envelope: EventEnvelope<string, unknown>;
    try {
      envelope = parseEventEnvelope(def as EventDef<unknown>, raw);
    } catch (error) {
      const issues =
        (error as { issues?: { path: (string | number)[]; code: string }[] }).issues ?? [];
      // Chemins et codes seulement : la valeur refusée pourrait être une PII.
      throw new BiovigilError('VALIDATION', 'errors.events.invalid_payload', {
        event: def.name,
        issues: issues.map((i) => `${i.path.join('.')}:${i.code}`),
      });
    }
    const entry: OutboxEntry = { envelope, status: 'pending' };
    this.outbox.push(entry);
    const managed = this.opts.transactions.isManaged(ctx.tx);
    this.opts.transactions.onRollback(ctx.tx, () => {
      const i = this.outbox.indexOf(entry);
      if (i >= 0) this.outbox.splice(i, 1);
    });
    await this.opts.transactions.afterCommit(ctx.tx, () => {
      entry.status = 'committed';
      if (this.opts.delivery === 'auto' && managed) void this.drain();
    });
    if (this.opts.delivery === 'auto' && !managed) void this.drain();
    return { eventId: envelope.id };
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
    const parsed = eventSubscriptionDefSchema.safeParse({ consumer, event: def.name });
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.events.consumer_name', { consumer });
    }
    this.assertRegistered(def as EventDef<unknown>);
    const consumerModule = consumer.split('.')[0] as ModuleCode;
    const registered = findRegisteredEvent(def.name);
    if (!registered)
      throw new BiovigilError('VALIDATION', 'errors.events.unregistered', { event: def.name });
    if (registered.emitter === consumerModule) {
      throw new BiovigilError('VALIDATION', 'errors.events.self_subscription', {
        consumer,
        event: def.name,
      });
    }
    if (
      this.opts.strictSubscriptions !== false &&
      ![...registered.declaredConsumers, ...registered.announcedConsumers].includes(consumerModule)
    ) {
      throw new BiovigilError('VALIDATION', 'errors.events.undeclared_consumer', {
        consumer,
        event: def.name,
      });
    }
    if (this.subscriptions.some((s) => s.consumer === consumer && s.def.name === def.name)) {
      throw new BiovigilError('CONFLICT', 'errors.events.duplicate_subscription', {
        consumer,
        event: def.name,
      });
    }
    this.subscriptions.push({
      consumer,
      def: def as EventDef<unknown>,
      handler: handler as Handler,
      retries: Math.max(0, opts.retries ?? 3),
    });
  }

  /** Bus limité à un module : refuse de publier un événement dont l'émetteur est un autre module. */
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
   * Livre les événements validés aux abonnés (au moins une fois ; idempotence par
   * `(consumer, eventId)`). Chaque livraison s'exécute dans sa propre transaction simulée.
   */
  async drain(): Promise<DrainReport> {
    if (this.draining) await this.draining;
    const run = this.deliverAll();
    this.draining = run;
    try {
      return await run;
    } finally {
      if (this.draining === run) this.draining = undefined;
    }
  }

  private async deliverAll(): Promise<DrainReport> {
    const report: DrainReport = { delivered: 0, skippedAlreadyProcessed: 0, failed: 0 };
    // Boucle indexée : un consommateur peut publier pendant la livraison.
    for (let i = 0; i < this.outbox.length; i++) {
      const entry = this.outbox[i];
      if (!entry) continue;
      if (entry.status !== 'committed') continue;
      for (const sub of this.subscriptions.filter((s) => s.def.name === entry.envelope.name)) {
        const r = await this.deliver(sub, entry.envelope);
        report[r]++;
      }
    }
    return report;
  }

  private async deliver(
    sub: Subscription,
    envelope: EventEnvelope<string, unknown>,
  ): Promise<keyof DrainReport> {
    const key = `${sub.consumer}\u0000${envelope.id}`;
    if (this.processed.has(key)) return 'skippedAlreadyProcessed';
    if (this.dead.some((d) => d.consumer === sub.consumer && d.eventId === envelope.id))
      return 'failed';
    let lastError: unknown;
    for (let attempt = 1; attempt <= sub.retries + 1; attempt++) {
      try {
        const evt = parseEventEnvelope(sub.def, envelope);
        await this.opts.transactions.run(
          { actor: systemActor(), locale: 'fr', correlationId: envelope.correlationId },
          async (tctx) => {
            await sub.handler(evt, tctx);
            await this.opts.transactions.afterCommit(tctx.tx, () => {
              this.processed.add(key);
            });
          },
        );
        return 'delivered';
      } catch (error) {
        lastError = error;
      }
    }
    this.dead.push({
      consumer: sub.consumer,
      eventId: envelope.id,
      eventName: envelope.name,
      attempts: sub.retries + 1,
      errorCode: codeOf(lastError),
    });
    return 'failed';
  }

  // ───────── Outils réservés aux tests (hors contrat) ─────────

  /**
   * Simule une redélivrance (livraison « au moins une fois ») : rejoue la livraison d'un
   * événement ; un consommateur qui l'a déjà traité est ignoré (`ProcessedEvent`).
   */
  async redeliver(eventId: UUID): Promise<DrainReport> {
    const report: DrainReport = { delivered: 0, skippedAlreadyProcessed: 0, failed: 0 };
    const entry = this.outbox.find((e) => e.envelope.id === eventId && e.status === 'committed');
    if (!entry) return report;
    for (const sub of this.subscriptions.filter((s) => s.def.name === entry.envelope.name)) {
      report[await this.deliver(sub, entry.envelope)]++;
    }
    return report;
  }

  /** Événements validés (publiés), éventuellement filtrés par nom. */
  published(name?: string): EventEnvelope<string, unknown>[] {
    return this.outbox
      .filter((e) => e.status === 'committed' && (name === undefined || e.envelope.name === name))
      .map((e) => e.envelope);
  }

  /** Contenu de l'outbox (y compris les événements de transactions non validées). */
  outboxEntries(): readonly OutboxEntry[] {
    return this.outbox;
  }

  /** Lettres mortes. */
  deadLetters(): readonly DeadLetter[] {
    return this.dead;
  }

  /** Vrai si le consommateur a traité l'événement. */
  isProcessed(consumer: string, eventId: UUID): boolean {
    return this.processed.has(`${consumer}\u0000${eventId}`);
  }
}
