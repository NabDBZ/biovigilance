/**
 * Projecteur d'événements de M8 (lot M8-04) : événements → `m8_fact_daily` et `m8_entity_state`.
 *
 * - **Idempotent** : un fait est unique par (type de fait, événement source) ; une mise à jour
 *   d'état déjà appliquée ne change rien.
 * - **Déterministe et commutatif** : l'état final ne dépend pas de l'ordre de livraison. L'ordre
 *   total est (`occurredAt`, identifiant d'événement) ; l'état et la fermeture viennent de la
 *   dernière transition, l'ouverture est le plus ancien instant d'événement connu, les attributs
 *   booléens se cumulent (OU).
 * - **Reconstructible** : `rebuild` vide la projection et rejoue un flux d'événements ; le rejeu
 *   complet redonne exactement le même état.
 *
 * @packageDocumentation
 */
import type { M8Fact } from '@biovigil/contracts/m8';
import { dayOfInstant } from '../metrics/intervals.js';
import { M8_EVENT_MAPPINGS, type FactDims, type StateEffect } from './mappings.js';

/** Événement reçu (enveloppe du bus, charge utile sans PII). */
export interface ProjectedEvent {
  id: string;
  name: string;
  occurredAt: string;
  payload: Record<string, unknown>;
}

/** Fait quotidien stocké. */
export interface StoredFact {
  factKind: string;
  day: string;
  dims: FactDims;
  count: number;
  sourceEventId: string;
  asOf: string;
}

/** État courant d'une entité. */
export interface StoredState {
  entityKind: string;
  entityId: string;
  presentationId: string | null;
  state: string;
  openedAt: string;
  closedAt: string | null;
  attributes: Record<string, string | number | boolean | null>;
  /** Clé d'ordre de la dernière transition (`occurredAt|id`). */
  lastKey: string;
  lastEventId: string;
}

/** Stockage de la projection. */
export interface ProjectionStore {
  /** Ajoute un fait ; `false` si (type, événement) existe déjà. */
  insertFact(fact: StoredFact): Promise<boolean>;
  getState(entityKind: string, entityId: string): Promise<StoredState | null>;
  putState(state: StoredState): Promise<void>;
  /** Vide les faits d'événements et les états (les faits lus par agrégat sont conservés). */
  clear(): Promise<void>;
}

/** Clé d'ordre total d'un événement. */
export const eventKey = (e: Pick<ProjectedEvent, 'id' | 'occurredAt'>): string =>
  `${new Date(e.occurredAt).toISOString()}|${e.id}`;

/** Fusion commutative d'une transition dans l'état courant. */
export function mergeState(
  cur: StoredState | null,
  eff: StateEffect,
  evt: ProjectedEvent,
): StoredState {
  const key = eventKey(evt);
  const at = new Date(eff.at ?? evt.occurredAt).toISOString();
  const attrs = { ...(cur?.attributes ?? {}) };
  const newer = !cur || key > cur.lastKey;
  for (const [k, v] of Object.entries(eff.attributes ?? {})) {
    if (typeof v === 'boolean') attrs[k] = attrs[k] === true || v;
    else if (newer || !(k in attrs)) attrs[k] = v;
  }
  // Ouverture = plus ancien instant connu de l'entité (commutatif, quel que soit l'ordre).
  const openedAt = cur && cur.openedAt < at ? cur.openedAt : at;
  if (!newer && cur) {
    return {
      ...cur,
      openedAt,
      attributes: attrs,
      presentationId: cur.presentationId ?? eff.presentationId ?? null,
    };
  }
  return {
    entityKind: eff.entityKind,
    entityId: eff.entityId,
    presentationId: eff.presentationId ?? cur?.presentationId ?? null,
    state: eff.state,
    openedAt,
    closedAt: eff.closes ? at : null,
    attributes: attrs,
    lastKey: key,
    lastEventId: evt.id,
  };
}

/** Service de projection. */
export class ProjectionService {
  constructor(private readonly store: ProjectionStore) {}

  /** Applique un événement (rien si l'événement n'est pas consommé par M8). */
  async apply(evt: ProjectedEvent): Promise<void> {
    const mapping = M8_EVENT_MAPPINGS[evt.name];
    if (!mapping) return;
    for (const eff of mapping(evt.payload, evt.occurredAt)) {
      if (eff.type === 'fact') {
        await this.store.insertFact({
          factKind: `ev.${evt.name}`,
          day: dayOfInstant(eff.at ?? evt.occurredAt),
          dims: eff.dims,
          count: 1,
          sourceEventId: evt.id,
          asOf: evt.occurredAt,
        });
      } else if (eff.entityId) {
        const cur = await this.store.getState(eff.entityKind, eff.entityId);
        await this.store.putState(mergeState(cur, eff, evt));
      }
    }
  }

  /** Reconstruit la projection depuis un flux d'événements (vide puis rejoue dans l'ordre total). */
  async rebuild(events: Iterable<ProjectedEvent>): Promise<void> {
    await this.store.clear();
    const ordered = [...events].sort((a, b) => (eventKey(a) < eventKey(b) ? -1 : 1));
    for (const e of ordered) await this.apply(e);
  }
}

/** Faits du moteur issus des états courants (`state.<type>` : ouvert de `opened_at` à `closed_at`). */
export function stateFacts(states: readonly StoredState[]): M8Fact[] {
  return states.map((s) => ({
    kind: `state.${s.entityKind}`,
    at: dayOfInstant(s.openedAt),
    until: s.closedAt ? dayOfInstant(s.closedAt) : null,
    dims: {
      state: s.state,
      ...(s.presentationId ? { presentationId: s.presentationId } : {}),
      ...s.attributes,
    },
    count: 1,
  }));
}

/** Faits du moteur issus des faits quotidiens d'événements. */
export function eventFacts(facts: readonly StoredFact[]): M8Fact[] {
  return facts.map((f) => ({ kind: f.factKind, at: f.day, dims: f.dims, count: f.count }));
}

/** Stockage en mémoire (tests et reconstruction à blanc). */
export class InMemoryProjectionStore implements ProjectionStore {
  readonly facts = new Map<string, StoredFact>();
  readonly states = new Map<string, StoredState>();

  async insertFact(fact: StoredFact): Promise<boolean> {
    const k = `${fact.factKind}|${fact.sourceEventId}`;
    if (this.facts.has(k)) return false;
    this.facts.set(k, fact);
    return true;
  }
  async getState(kind: string, id: string): Promise<StoredState | null> {
    return this.states.get(`${kind}|${id}`) ?? null;
  }
  async putState(s: StoredState): Promise<void> {
    this.states.set(`${s.entityKind}|${s.entityId}`, s);
  }
  async clear(): Promise<void> {
    this.facts.clear();
    this.states.clear();
  }
  /** Instantané canonique (comparaison de deux rejeux). */
  snapshot(): { facts: StoredFact[]; states: StoredState[] } {
    const byKey = <
      T extends {
        sourceEventId?: string;
        entityKind?: string;
        entityId?: string;
        factKind?: string;
      },
    >(
      m: Map<string, T>,
    ) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
    return { facts: byKey(this.facts), states: byKey(this.states) };
  }
}
