/**
 * Bus d'événements interne avec outbox transactionnelle (M0 §7.1.11 ; implémentation
 * `packages/events`).
 *
 * Nom : `préfixe.entité.verbe_passé` ; un préfixe appartient à un seul module
 * (`04_registres_transverses.md` §3.1) ; charges utiles **sans PII** (identifiants, codes,
 * dates, booléens), validées par des schémas Zod stricts ; livraison au moins une fois,
 * consommateurs idempotents (`ProcessedEvent`).
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import type { Actor, IsoInstant, ModuleCode, RequestContext, TxClient, UUID } from '../common.js';

/** Enveloppe d'un événement publié. */
export interface EventEnvelope<TName extends string = string, TPayload = unknown> {
  id: UUID;
  name: TName;
  schemaVersion: number;
  occurredAt: IsoInstant;
  actor?: { kind: Actor['kind']; id: UUID };
  correlationId: string;
  /** Aucune PII (validé par Zod). */
  payload: TPayload;
}

/** Définition d'un événement : nom, version du schéma, schéma de la charge utile, module émetteur. */
export interface EventDef<TPayload = unknown, TName extends string = string> {
  name: TName;
  schemaVersion: number;
  payload: z.ZodType<TPayload>;
  owner: ModuleCode;
}

/** Bus d'événements. */
export interface EventBus {
  /** Écrit dans l'outbox, dans la transaction métier ; la publication suit le commit (au moins une fois). */
  publish<T>(
    ctx: RequestContext & { tx: TxClient },
    def: EventDef<T>,
    payload: T,
  ): Promise<{ eventId: UUID }>;
  /** Consommateur nommé ; idempotence garantie par `ProcessedEvent(consumer, eventId)`. */
  subscribe<T>(
    consumer: string,
    def: EventDef<T>,
    handler: (
      evt: EventEnvelope<string, T>,
      ctx: RequestContext & { tx: TxClient },
    ) => Promise<void>,
    opts?: { retries?: number; backoffMs?: number },
  ): void;
}

export * from './define.js';
export * from './core.js';
export * from './submission.js';
export * from './m4/index.js';
export * from './m1/index.js';
export * from './m2.js';
export * from './m3.js';
export * from './m5/index.js';
export * from './m7/index.js';
