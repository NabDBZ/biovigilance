// Relais unique et files par module consommateur (décision 2026-11-29b) : le relais du
// travailleur route les livraisons des abonnements déclarés vers `<base>-<module>` ; le
// processus API consomme les files des modules métier. Données synthétiques.
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coreReferentialUpdated, m1, m4, type TxClient, type UUID } from '@biovigil/contracts';
import {
  PrismaEventBus,
  connectionFromUrl,
  createEventsRuntime,
  createModuleConsumers,
  moduleQueueName,
} from '../src/index.js';
import {
  REDIS_URL,
  createMigratedDb,
  hasDatabase,
  hasRedis,
  referentialPayload,
  uniqueQueueName,
  userContext,
  waitFor,
  type ScratchDb,
} from './helpers.js';

describe('moduleQueueName', () => {
  it('une file par module, sans « : »', () => {
    expect(moduleQueueName('m1')).toBe('biovigil-events-m1');
    expect(moduleQueueName('m6', 'x')).toBe('x-m6');
  });
});

describe.skipIf(!hasDatabase || !hasRedis)('Routage par module (PostgreSQL + Redis)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;

  beforeAll(async () => {
    db = await createMigratedDb('routing');
    prisma = new PrismaClient({ datasourceUrl: db.url });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('le relais du travailleur remet aux consommateurs de M1 hébergés par l’API', async () => {
    const base = uniqueQueueName('route');
    const manifests = [m1.M1_MANIFEST, m4.m4Manifest];
    // Travailleur : relais unique, aucun abonnement métier, consomme seulement la file de M0.
    const worker = createEventsRuntime({
      prisma,
      manifests,
      redisUrl: REDIS_URL!,
      queueName: base,
      routeByModule: true,
      pollIntervalMs: 50,
    });
    // API : abonnement de M1 et répartiteur de la file `m1` ; M4 non hébergé.
    const apiBus = new PrismaEventBus({ prisma, manifests });
    const seen: UUID[] = [];
    apiBus.subscribe('m1.product_cache_refresh', coreReferentialUpdated, async (evt) => {
      seen.push(evt.id);
    });
    const api = createModuleConsumers({
      bus: apiBus,
      connection: connectionFromUrl(REDIS_URL!),
      modules: ['m1'],
      queueName: base,
    });
    worker.start();
    api.start();
    try {
      const { eventId } = await prisma.$transaction((tx) =>
        worker.bus.publish(
          { ...userContext(), tx: tx as unknown as TxClient },
          coreReferentialUpdated,
          referentialPayload(),
        ),
      );
      await waitFor(() => seen.includes(eventId));
      // La livraison de M4 (déclarée, non hébergée) attend dans sa propre file.
      const m4Queue = new Queue(moduleQueueName('m4', base), {
        connection: connectionFromUrl(REDIS_URL!),
      });
      expect(await m4Queue.getJobCounts('waiting')).toMatchObject({ waiting: 1 });
      await m4Queue.obliterate({ force: true });
      await m4Queue.close();
      const row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id: eventId } });
      expect(row.publishedAt).not.toBeNull();
    } finally {
      await api.close();
      await worker.close();
    }
  });
});
