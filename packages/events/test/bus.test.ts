import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  coreReferentialUpdated,
  defineManifest,
  m1,
  m4,
  type EventDef,
  type EventEnvelope,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { PermanentDeliveryError, PrismaEventBus } from '../src/index.js';
import {
  PII_CANARY,
  createMigratedDb,
  hasDatabase,
  referentialPayload,
  rejection,
  userContext,
  type ScratchDb,
} from './helpers.js';

const unregistered: EventDef<{ id: string }> = {
  name: 'core.synthetic.never_registered',
  schemaVersion: 1,
  owner: 'm0',
  payload: z.object({ id: z.string() }).strict(),
};

const foreignPrefix: EventDef<{ id: string }> = {
  name: 'icsr.case.created',
  schemaVersion: 1,
  owner: 'm0',
  payload: z.object({ id: z.string() }).strict(),
};

describe.skipIf(!hasDatabase)('PrismaEventBus — outbox transactionnelle (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let bus: PrismaEventBus;

  beforeAll(async () => {
    db = await createMigratedDb('bus');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    bus = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST, m4.m4Manifest] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  const inTx = <T>(fn: (tx: TxClient) => Promise<T>) =>
    prisma.$transaction((tx) => fn(tx as unknown as TxClient));

  describe('validation à la publication', () => {
    it('refuse un événement hors registre ou hors du préfixe de son émetteur', async () => {
      const ctx = userContext();
      expect(
        (await rejection(inTx((tx) => bus.publish({ ...ctx, tx }, unregistered, { id: 'x' }))))
          .code,
      ).toBe('VALIDATION');
      expect(
        (await rejection(inTx((tx) => bus.publish({ ...ctx, tx }, foreignPrefix, { id: 'x' }))))
          .code,
      ).toBe('VALIDATION');
      // Vue limitée à M1 : publier un événement `core.*` est refusé.
      expect(
        (
          await rejection(
            inTx((tx) =>
              bus
                .forModule('m1')
                .publish({ ...ctx, tx }, coreReferentialUpdated, referentialPayload()),
            ),
          )
        ).code,
      ).toBe('FORBIDDEN');
      expect(await prisma.eventOutbox.count()).toBe(0);
    });

    it('REQ-M0-060 : refuse une charge utile non conforme au schéma, sans renvoyer la valeur', async () => {
      const ctx = userContext();
      const err = await rejection(
        inTx((tx) =>
          bus.publish({ ...ctx, tx }, coreReferentialUpdated, {
            ...referentialPayload(),
            patientName: PII_CANARY,
          } as never),
        ),
      );
      expect(err.code).toBe('VALIDATION');
      expect(err.text).not.toContain(PII_CANARY);
      expect(
        (
          await rejection(
            inTx((tx) =>
              bus.publish({ ...ctx, tx }, coreReferentialUpdated, {
                ...referentialPayload(),
                kind: 'pas_un_type',
              } as never),
            ),
          )
        ).code,
      ).toBe('VALIDATION');
    });

    it('refuse une publication hors transaction', async () => {
      expect(
        (
          await rejection(
            bus.publish(userContext() as never, coreReferentialUpdated, referentialPayload()),
          )
        ).code,
      ).toBe('INVALID_STATE');
    });

    it('refuse un événement absent du manifeste de son émetteur, quand celui-ci est chargé', async () => {
      const m1Bus = new PrismaEventBus({
        prisma,
        manifests: [defineManifest({ ...m1.M1_MANIFEST, events: [] })],
      });
      const def = m1.M1_EVENTS[0]! as unknown as EventDef<unknown>;
      expect(
        (await rejection(inTx((tx) => m1Bus.publish({ ...userContext(), tx }, def, {})))).key,
      ).toBe('errors.events.not_in_emitter_manifest');
    });
  });

  describe('validation des abonnements (manifeste et registre)', () => {
    it('exige un abonnement déclaré dans le manifeste du consommateur', () => {
      const local = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST] });
      expect(() =>
        local.subscribe('m1.product_cache_refresh', coreReferentialUpdated, async () => {}),
      ).not.toThrow();
      expect(() =>
        local.subscribe('m1.product_cache_refresh', coreReferentialUpdated, async () => {}),
      ).toThrow(/CONFLICT/);
      // Module consommateur au registre, mais abonnement absent du manifeste.
      expect(() =>
        local.subscribe('m1.not_in_manifest', coreReferentialUpdated, async () => {}),
      ).toThrow(/VALIDATION/);
      // Manifeste de M4 non chargé : abonnement refusé.
      expect(() =>
        local.subscribe('m4.referential_sync', coreReferentialUpdated, async () => {}),
      ).toThrow(/VALIDATION/);
    });

    it("refuse un consommateur hors registre, l'émetteur lui-même ou un nom mal formé", () => {
      const local = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST] });
      expect(() =>
        local.subscribe('m6.undeclared', coreReferentialUpdated, async () => {}),
      ).toThrow();
      expect(() => local.subscribe('m0.self', coreReferentialUpdated, async () => {})).toThrow();
      expect(() => local.subscribe('pas un nom', coreReferentialUpdated, async () => {})).toThrow();
      expect(() => local.subscribe('m1.x', unregistered, async () => {})).toThrow();
      expect(() =>
        local
          .forModule('m4')
          .subscribe('m1.product_cache_refresh', coreReferentialUpdated, async () => {}),
      ).toThrow();
    });
  });

  it('écrit l’événement dans la même transaction que l’écriture métier (annulation = rien)', async () => {
    const ctx = userContext();
    const businessWrite = (tx: TxClient) =>
      (tx as unknown as PrismaClient).fileObject.create({
        data: {
          bucket: 'biovigil-test',
          objectKey: `files/${randomUUID()}`,
          objectVersionId: 'v1',
          sizeBytes: 1n,
          mime: 'text/plain',
          sha256: 'a'.repeat(64),
          uploadedBy: ctx.actor.id,
        },
      });
    const before = await prisma.eventOutbox.count();
    let rolledBackId: UUID | undefined;
    await expect(
      inTx(async (tx) => {
        await businessWrite(tx);
        rolledBackId = (
          await bus.publish({ ...ctx, tx }, coreReferentialUpdated, referentialPayload())
        ).eventId;
        throw new Error('annulation synthétique');
      }),
    ).rejects.toThrow('annulation synthétique');
    expect(rolledBackId).toBeDefined();
    expect(await prisma.eventOutbox.findUnique({ where: { id: rolledBackId! } })).toBeNull();
    expect(await prisma.eventOutbox.count()).toBe(before);

    const p = referentialPayload();
    const { eventId } = await inTx(async (tx) => {
      const file = await businessWrite(tx);
      expect(file.id).toBeDefined();
      return bus.publish({ ...ctx, tx }, coreReferentialUpdated, p);
    });
    const row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id: eventId } });
    expect(row).toMatchObject({
      name: 'core.referential.updated',
      schemaVersion: 1,
      payload: p,
      actorId: ctx.actor.id,
      actorKind: ctx.actor.kind,
      correlationId: ctx.correlationId,
      publishedAt: null,
      attempts: 0,
    });
    expect(eventId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    // Contrats 0.3.0 (`event_outbox.actor_kind`) : l'enveloppe livrée porte l'acteur.
    expect((await bus.envelope(eventId))?.actor).toEqual({
      kind: ctx.actor.kind,
      id: ctx.actor.id,
    });
    // La nature de l'acteur est figée comme les autres colonnes (déclencheur de la base).
    await expect(
      prisma.eventOutbox.update({ where: { id: eventId }, data: { actorKind: 'system' } }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
  });

  it('REQ-M0-022 : un événement publié est immuable et jamais supprimé (déclencheur de la base)', async () => {
    const { eventId } = await inTx((tx) =>
      bus.publish({ ...userContext(), tx }, coreReferentialUpdated, referentialPayload()),
    );
    await prisma.eventOutbox.update({ where: { id: eventId }, data: { publishedAt: new Date() } });
    await expect(
      prisma.eventOutbox.update({ where: { id: eventId }, data: { attempts: 9 } }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    await expect(
      prisma.$executeRaw`DELETE FROM "event_outbox" WHERE "id" = ${eventId}::uuid`,
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
  });

  describe('livraison idempotente (processed_events)', () => {
    it('une double livraison est traitée une seule fois, y compris en parallèle', async () => {
      const local = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST, m4.m4Manifest] });
      const seen: EventEnvelope<string, unknown>[] = [];
      local.subscribe('m1.product_cache_refresh', coreReferentialUpdated, async (evt) => {
        seen.push(evt);
        await new Promise((r) => setTimeout(r, 50));
      });
      const ctx = userContext();
      const p = referentialPayload();
      const { eventId } = await inTx((tx) =>
        local.publish({ ...ctx, tx }, coreReferentialUpdated, p),
      );

      const outcomes = await Promise.all([
        local.deliver(eventId, 'm1.product_cache_refresh'),
        local.deliver(eventId, 'm1.product_cache_refresh'),
      ]);
      expect(outcomes.sort()).toEqual(['delivered', 'duplicate']);
      expect(await local.deliver(eventId, 'm1.product_cache_refresh')).toBe('duplicate');
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({
        id: eventId,
        name: 'core.referential.updated',
        schemaVersion: 1,
        correlationId: ctx.correlationId,
        payload: p,
      });
      expect(
        await prisma.processedEvent.count({
          where: { eventId, consumer: 'm1.product_cache_refresh' },
        }),
      ).toBe(1);
      expect(local.metrics.snapshot()).toMatchObject({ delivered: 1, duplicatesSkipped: 2 });
    });

    it('un échec du consommateur annule ses écritures et son marquage : la reprise le retraite', async () => {
      const local = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST] });
      let calls = 0;
      const objectKey = `files/${randomUUID()}`;
      local.subscribe('m1.product_cache_refresh', coreReferentialUpdated, async (_evt, ctx) => {
        calls++;
        await (ctx.tx as unknown as PrismaClient).fileObject.create({
          data: {
            bucket: 'biovigil-test',
            objectKey,
            objectVersionId: `v${calls}`,
            sizeBytes: 1n,
            mime: 'text/plain',
            sha256: 'b'.repeat(64),
            uploadedBy: ctx.actor.id,
          },
        });
        if (calls === 1) throw new Error('panne synthétique');
      });
      const { eventId } = await inTx((tx) =>
        local.publish({ ...userContext(), tx }, coreReferentialUpdated, referentialPayload()),
      );
      await expect(local.deliver(eventId, 'm1.product_cache_refresh')).rejects.toThrow('panne');
      expect(await prisma.processedEvent.count({ where: { eventId } })).toBe(0);
      expect(await prisma.fileObject.count({ where: { objectKey } })).toBe(0);
      expect(await local.deliver(eventId, 'm1.product_cache_refresh')).toBe('delivered');
      expect(await prisma.fileObject.count({ where: { objectKey } })).toBe(1);
      expect(calls).toBe(2);
    });

    it('livraison impossible : événement ou abonnement inconnu (erreur permanente)', async () => {
      await expect(
        bus.deliver(randomUUID() as UUID, 'm1.product_cache_refresh'),
      ).rejects.toBeInstanceOf(PermanentDeliveryError);
      const { eventId } = await inTx((tx) =>
        bus.publish({ ...userContext(), tx }, coreReferentialUpdated, referentialPayload()),
      );
      await expect(bus.deliver(eventId, 'm1.product_cache_refresh')).rejects.toBeInstanceOf(
        PermanentDeliveryError,
      );
    });
  });
});
