/**
 * Stockage PostgreSQL de la projection (`m8_fact_daily`, `m8_entity_state`) : écrit par les
 * consommateurs d'événements de M8, dans la transaction du bus quand elle est fournie.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import type { FactDims } from './mappings.js';
import type { ProjectionStore, StoredFact, StoredState } from './projector.js';

type Db = PrismaClient | Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown): string | null =>
  typeof v === 'string' && UUID.test(v) ? v : null;
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Clé d'ordre persistée dans `attributes` (dernière transition appliquée). */
const KEY_ATTR = '_k';

/** Projection PostgreSQL. */
export class PrismaProjectionStore implements ProjectionStore {
  constructor(private readonly db: Db) {}

  async insertFact(f: StoredFact): Promise<boolean> {
    try {
      await this.db.m8FactDaily.create({
        data: {
          factKind: f.factKind,
          day: new Date(`${f.day}T00:00:00Z`),
          productId: uuidOrNull(f.dims['productId']),
          productPresentationId: uuidOrNull(f.dims['presentationId']),
          substanceId: uuidOrNull(f.dims['substanceId']),
          partnerId: uuidOrNull(f.dims['partnerId']),
          rsdSchedule: strOrNull(f.dims['rsdSchedule']),
          protocolKind: strOrNull(f.dims['protocolKind']),
          protocolRef: strOrNull(f.dims['protocolRef']),
          ruleCode: strOrNull(f.dims['ruleCode']),
          dimensionKey: f.dims as Prisma.InputJsonValue,
          valueNum: f.count,
          sourceEventId: uuidOrNull(f.sourceEventId),
          asOf: new Date(f.asOf),
        },
      });
      return true;
    } catch (e) {
      // Unicité (type de fait, événement) : déjà projeté (rejeu, livraison multiple).
      if ((e as { code?: string }).code === 'P2002') return false;
      throw e;
    }
  }

  async getState(entityKind: string, entityId: string): Promise<StoredState | null> {
    const r = await this.db.m8EntityState.findUnique({
      where: { entityKind_entityId: { entityKind, entityId } },
    });
    if (!r) return null;
    const { [KEY_ATTR]: key, ...attributes } = r.attributes as Record<string, never>;
    return {
      entityKind: r.entityKind,
      entityId: r.entityId,
      presentationId: r.productPresentationId,
      state: r.state,
      openedAt: r.openedAt.toISOString(),
      closedAt: r.closedAt ? r.closedAt.toISOString() : null,
      attributes: attributes as StoredState['attributes'],
      lastKey: typeof key === 'string' ? key : '',
      lastEventId: r.lastEventId ?? '',
    };
  }

  async putState(s: StoredState): Promise<void> {
    const data = {
      productPresentationId: uuidOrNull(s.presentationId),
      state: s.state,
      openedAt: new Date(s.openedAt),
      closedAt: s.closedAt ? new Date(s.closedAt) : null,
      attributes: { ...s.attributes, [KEY_ATTR]: s.lastKey } as Prisma.InputJsonValue,
      lastEventId: uuidOrNull(s.lastEventId),
    };
    await this.db.m8EntityState.upsert({
      where: { entityKind_entityId: { entityKind: s.entityKind, entityId: s.entityId } },
      create: { entityKind: s.entityKind, entityId: s.entityId, ...data },
      update: data,
    });
  }

  async clear(): Promise<void> {
    // Projection dérivée et reconstructible (aucun enregistrement réglementé) : purge permise.
    // eslint-disable-next-line no-restricted-syntax -- projection dérivée
    await this.db.m8FactDaily.deleteMany({ where: { pullId: null } });
    // eslint-disable-next-line no-restricted-syntax -- projection dérivée
    await this.db.m8EntityState.deleteMany({});
  }

  /** Faits d'événements stockés (lecture pour le moteur). */
  async listFacts(): Promise<StoredFact[]> {
    const rows = await this.db.m8FactDaily.findMany({
      where: { pullId: null },
      orderBy: [{ day: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      factKind: r.factKind,
      day: r.day.toISOString().slice(0, 10),
      dims: r.dimensionKey as FactDims,
      count: Number(r.valueNum),
      sourceEventId: r.sourceEventId ?? '',
      asOf: r.asOf.toISOString(),
    }));
  }

  /** États courants. */
  async listStates(): Promise<StoredState[]> {
    const rows = await this.db.m8EntityState.findMany({
      orderBy: [{ entityKind: 'asc' }, { entityId: 'asc' }],
    });
    return rows.map((r) => {
      const { [KEY_ATTR]: key, ...attributes } = r.attributes as Record<string, never>;
      return {
        entityKind: r.entityKind,
        entityId: r.entityId,
        presentationId: r.productPresentationId,
        state: r.state,
        openedAt: r.openedAt.toISOString(),
        closedAt: r.closedAt ? r.closedAt.toISOString() : null,
        attributes: attributes as StoredState['attributes'],
        lastKey: typeof key === 'string' ? key : '',
        lastEventId: r.lastEventId ?? '',
      };
    });
  }
}
