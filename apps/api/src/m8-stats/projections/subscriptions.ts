/**
 * Abonnements de M8 (manifeste `M8_SUBSCRIPTIONS` : 58 événements, spec §8) : chaque consommateur
 * `m8.projection_<événement>` est nommé et idempotent (`ProcessedEvent` du bus) et alimente la
 * projection. Les consommateurs sont hébergés par le processus API (décision 2026-11-29b).
 *
 * @packageDocumentation
 */
import * as contracts from '@biovigil/contracts';
import type { EventBus, EventDef, TxClient } from '@biovigil/contracts';
import { M8_CONSUMED_EVENTS, m8ConsumerName } from '@biovigil/contracts/m8';
import { ProjectionService, type ProjectionStore } from './projector.js';

/** Définitions d'événements des contrats, par nom. */
function eventDefsByName(): Map<string, EventDef<unknown>> {
  const out = new Map<string, EventDef<unknown>>();
  for (const v of Object.values(contracts)) {
    const d = v as Partial<EventDef<unknown>> | null;
    if (d && typeof d === 'object' && typeof d.name === 'string' && d.payload && d.owner) {
      out.set(d.name, d as EventDef<unknown>);
    }
  }
  return out;
}

/** Enregistre les consommateurs de projection sur le bus. Renvoie les événements non trouvés. */
export function registerM8Projections(
  bus: EventBus,
  storeFor: (tx: TxClient) => ProjectionStore,
): string[] {
  const defs = eventDefsByName();
  const missing: string[] = [];
  for (const name of M8_CONSUMED_EVENTS) {
    const def = defs.get(name);
    if (!def) {
      missing.push(name);
      continue;
    }
    bus.subscribe(m8ConsumerName(name), def, async (evt, ctx) => {
      await new ProjectionService(storeFor(ctx.tx)).apply({
        id: evt.id,
        name: evt.name,
        occurredAt: evt.occurredAt,
        payload: (evt.payload ?? {}) as Record<string, unknown>,
      });
    });
  }
  return missing;
}
