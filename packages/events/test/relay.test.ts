import { PrismaClient } from '@prisma/client';
import { Queue, type RedisOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { coreReferentialUpdated, m1, m4, type TxClient, type UUID } from '@biovigil/contracts';
import {
  EventDispatcher,
  OutboxRelay,
  PrismaEventBus,
  connectionFromUrl,
  createEventsRuntime,
  deliveryJobId,
  outboxBacklog,
  type DeadLetterData,
  type DeliveryJobData,
} from '../src/index.js';
import {
  PII_CANARY,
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

const CONSUMER_M1 = 'm1.product_cache_refresh';
const CONSUMER_M4 = 'm4.referential_sync';

describe.skipIf(!hasDatabase || !hasRedis)(
  'Relais outbox → BullMQ → consommateurs (PostgreSQL + Redis)',
  () => {
    let db: ScratchDb;
    let prisma: PrismaClient;
    const closers: (() => Promise<unknown>)[] = [];

    beforeAll(async () => {
      db = await createMigratedDb('relay');
      prisma = new PrismaClient({ datasourceUrl: db.url });
    });

    afterEach(async () => {
      while (closers.length) await closers.pop()!();
    });

    afterAll(async () => {
      await prisma?.$disconnect();
      await db?.drop();
    });

    const connection = () => connectionFromUrl(REDIS_URL!);

    /** Bus + file + relais + répartiteur sur des files à usage unique. */
    function setup(label: string, handlerOpts: { retries?: number; backoffMs?: number } = {}) {
      const queueName = uniqueQueueName(label);
      const dlqName = `${queueName}-dlq`;
      const bus = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST, m4.m4Manifest] });
      const seen = { m1: [] as UUID[], m4: [] as UUID[] };
      const behaviour = { failM1: 0 as number, alwaysFailM1: false };
      bus.subscribe(
        CONSUMER_M1,
        coreReferentialUpdated,
        async (evt) => {
          if (behaviour.alwaysFailM1) throw new Error(`échec synthétique ${PII_CANARY}`);
          if (behaviour.failM1 > 0) {
            behaviour.failM1--;
            throw new Error('panne passagère synthétique');
          }
          seen.m1.push(evt.id);
        },
        handlerOpts,
      );
      bus.subscribe(CONSUMER_M4, coreReferentialUpdated, async (evt) => {
        seen.m4.push(evt.id);
      });
      const queue = new Queue<DeliveryJobData>(queueName, { connection: connection() });
      const dlq = new Queue<DeadLetterData>(dlqName, { connection: connection() });
      closers.push(async () => {
        await queue.obliterate({ force: true });
        await dlq.obliterate({ force: true });
        await queue.close();
        await dlq.close();
      });
      const relay = new OutboxRelay({ prisma, bus, queue, pollIntervalMs: 50 });
      closers.push(() => relay.stop());
      const startDispatcher = () => {
        const dispatcher = new EventDispatcher({
          bus,
          connection: connection(),
          queueName,
          deadLetterQueueName: dlqName,
          concurrency: 2,
        });
        closers.push(() => dispatcher.close());
        return dispatcher;
      };
      const publish = () =>
        prisma.$transaction((tx) =>
          bus.publish(
            { ...userContext(), tx: tx as unknown as TxClient },
            coreReferentialUpdated,
            referentialPayload(),
          ),
        );
      return { bus, queue, dlq, relay, seen, behaviour, startDispatcher, publish, queueName };
    }

    it('livre chaque événement validé à chaque consommateur déclaré (au moins une fois)', async () => {
      const t = setup('fanout');
      t.startDispatcher();
      const ids = [
        (await t.publish()).eventId,
        (await t.publish()).eventId,
        (await t.publish()).eventId,
      ];
      const report = await t.relay.runOnce();
      expect(report.published).toBeGreaterThanOrEqual(3);
      await waitFor(() => t.seen.m1.length === 3 && t.seen.m4.length === 3);
      expect(t.seen.m1.sort()).toEqual([...ids].sort());
      const rows = await prisma.eventOutbox.findMany({ where: { id: { in: ids } } });
      expect(rows.every((r) => r.publishedAt !== null && r.attempts === 1)).toBe(true);
      // Le consommateur voit l'événement avant la validation de la transaction qui inscrit
      // `processed_events` : attendre l'état en base plutôt que de le lire aussitôt.
      await waitFor(
        async () => (await prisma.processedEvent.count({ where: { eventId: { in: ids } } })) === 6,
      );
    });

    it('panne du relais (Redis indisponible) puis reprise : rien n’est perdu, tentatives comptées', async () => {
      const t = setup('outage');
      t.startDispatcher();
      // Relais branché sur un Redis injoignable.
      const brokenQueue = new Queue<DeliveryJobData>(t.queueName, {
        connection: {
          ...(connectionFromUrl('redis://127.0.0.1:1') as RedisOptions),
          retryStrategy: () => null,
        },
      });
      brokenQueue.on('error', () => undefined);
      closers.push(() => brokenQueue.close().catch(() => undefined));
      const brokenRelay = new OutboxRelay({ prisma, bus: t.bus, queue: brokenQueue });

      const { eventId } = await t.publish();
      const down = await brokenRelay.runOnce();
      expect(down.failed).toBe(1);
      const pending = await prisma.eventOutbox.findUniqueOrThrow({ where: { id: eventId } });
      expect(pending.publishedAt).toBeNull();
      expect(pending.attempts).toBe(1);
      expect((await outboxBacklog(prisma)).pending).toBeGreaterThanOrEqual(1);
      expect(t.bus.metrics.snapshot().relayFailures).toBe(1);

      // Relais arrêté pendant que d'autres événements sont publiés, puis redémarré.
      const later = (await t.publish()).eventId;
      t.relay.start();
      await waitFor(() => t.seen.m1.includes(eventId) && t.seen.m1.includes(later));
      await waitFor(() => t.seen.m4.includes(eventId) && t.seen.m4.includes(later));
      const recovered = await prisma.eventOutbox.findUniqueOrThrow({ where: { id: eventId } });
      expect(recovered.publishedAt).not.toBeNull();
      expect(recovered.attempts).toBe(2);
      await t.relay.stop();
      expect((await outboxBacklog(prisma)).pending).toBe(0);
    });

    it('chute du relais entre la remise et le marquage : remise répétée, traitement unique', async () => {
      const t = setup('crash');
      let crash = true;
      const crashingRelay = new OutboxRelay({
        prisma,
        bus: t.bus,
        queue: t.queue,
        afterEnqueue: () => {
          if (crash) throw new Error('chute synthétique du relais');
        },
      });
      const { eventId } = await t.publish();
      expect((await crashingRelay.runOnce()).failed).toBe(1);
      expect(
        (await prisma.eventOutbox.findUniqueOrThrow({ where: { id: eventId } })).publishedAt,
      ).toBeNull();

      t.startDispatcher();
      await waitFor(() => t.seen.m1.length === 1 && t.seen.m4.length === 1);

      // Reprise : l'événement est remis de nouveau (même identifiant de tâche).
      crash = false;
      expect((await crashingRelay.runOnce()).published).toBe(1);
      // Simule une redélivrance après purge de la tâche terminée : nouvelle tâche, même événement.
      await t.queue.add(
        'core.referential.updated',
        { eventId, consumer: CONSUMER_M1 },
        { jobId: `${deliveryJobId(eventId, CONSUMER_M1)}__redelivery` },
      );
      await waitFor(async () => (await t.queue.getCompletedCount()) >= 3);
      expect(t.seen.m1).toEqual([eventId]);
      expect(t.seen.m4).toEqual([eventId]);
      expect(await prisma.processedEvent.count({ where: { eventId } })).toBe(2);
      expect(t.bus.metrics.snapshot().duplicatesSkipped).toBeGreaterThanOrEqual(1);
    });

    it('reprend un consommateur en échec passager, avec délai croissant', async () => {
      const t = setup('retry', { retries: 3, backoffMs: 20 });
      t.behaviour.failM1 = 2;
      t.startDispatcher();
      const { eventId } = await t.publish();
      await t.relay.runOnce();
      await waitFor(() => t.seen.m1.length === 1);
      expect(t.seen.m1).toEqual([eventId]);
      // Le gestionnaire a réussi, mais BullMQ n'écrit l'état final de la tâche qu'ensuite :
      // attendre la complétion avant de lire `attemptsMade` (sinon test instable sous charge).
      await waitFor(
        async () =>
          (await (await t.queue.getJob(deliveryJobId(eventId, CONSUMER_M1)))?.isCompleted()) ??
          false,
      );
      const job = await t.queue.getJob(deliveryJobId(eventId, CONSUMER_M1));
      expect(job?.attemptsMade).toBe(3);
      expect(t.bus.metrics.snapshot().handlerFailures).toBe(2);
      expect(await t.dlq.count()).toBe(0);
    });

    it('REQ-M0-060 : après les reprises, la livraison part en lettres mortes avec un code seulement', async () => {
      const t = setup('dlq', { retries: 1, backoffMs: 10 });
      t.behaviour.alwaysFailM1 = true;
      t.startDispatcher();
      const { eventId } = await t.publish();
      await t.relay.runOnce();
      await waitFor(async () => (await t.dlq.count()) === 1);
      const [dead] = await t.dlq.getJobs(['waiting', 'delayed', 'paused', 'active', 'completed']);
      expect(dead?.data).toMatchObject({
        eventId,
        consumer: CONSUMER_M1,
        eventName: 'core.referential.updated',
        attempts: 2,
        errorCode: 'Error',
      });
      const failed = await t.queue.getJob(deliveryJobId(eventId, CONSUMER_M1));
      await waitFor(async () => (await failed?.isFailed()) ?? false);
      const fresh = await t.queue.getJob(deliveryJobId(eventId, CONSUMER_M1));
      expect(fresh?.failedReason ?? '').not.toContain(PII_CANARY);
      // Aucune trace de la valeur canari dans Redis.
      const redis = new Redis(REDIS_URL!);
      closers.push(() => redis.quit());
      const keys = await redis.keys(`bull:${t.queueName}*`);
      for (const key of keys) {
        const type = await redis.type(key);
        const dump =
          type === 'hash'
            ? JSON.stringify(await redis.hgetall(key))
            : type === 'string'
              ? ((await redis.get(key)) ?? '')
              : '';
        expect(dump).not.toContain(PII_CANARY);
      }
      expect(await prisma.processedEvent.count({ where: { eventId, consumer: CONSUMER_M1 } })).toBe(
        0,
      );
      // L'autre consommateur n'est pas affecté.
      await waitFor(() => t.seen.m4.includes(eventId));
      expect(t.bus.metrics.snapshot().deadLettered).toBe(1);
    });

    it('assemblage createEventsRuntime : démarrage, livraison, arrêt', async () => {
      const queueName = uniqueQueueName('runtime');
      const runtime = createEventsRuntime({
        prisma,
        manifests: [m1.M1_MANIFEST],
        redisUrl: REDIS_URL!,
        queueName,
        deadLetterQueueName: `${queueName}-dlq`,
        pollIntervalMs: 50,
      });
      const seen: UUID[] = [];
      runtime.bus.forModule('m1').subscribe(CONSUMER_M1, coreReferentialUpdated, async (evt) => {
        seen.push(evt.id);
      });
      closers.push(async () => {
        await runtime.queue.obliterate({ force: true });
        await runtime.dispatcher.deadLetters.obliterate({ force: true });
        await runtime.close();
      });
      runtime.start();
      const { eventId } = await prisma.$transaction((tx) =>
        runtime.bus.publish(
          { ...userContext(), tx: tx as unknown as TxClient },
          coreReferentialUpdated,
          referentialPayload(),
        ),
      );
      // Sous charge (suite complète en parallèle), le relais peut mettre plus de 10 s ; le compteur
      // `delivered` n'est incrémenté qu'après le retour du consommateur : l'attendre aussi.
      await waitFor(() => seen.includes(eventId), 30_000);
      await waitFor(() => runtime.metrics.snapshot().delivered >= 1, 30_000);
    });
  },
);
