/**
 * Contrat de `EventBus` (M0 §7.1.11 ; registre 04 §3.2) : inscription au registre, préfixe du
 * module émetteur, charges utiles strictes sans PII, outbox transactionnelle, idempotence.
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  coreReferentialUpdated,
  type EventDef,
  type EventEnvelope,
  type UUID,
} from '@biovigil/contracts';
import {
  errorText,
  expectRejection,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';
import { PII_CANARY } from './audit.contract.js';

/** Événement factice absent du registre 04 §3.3 (préfixe `core`). */
const unregistered: EventDef<{ id: string }> = {
  name: 'core.synthetic.never_registered',
  schemaVersion: 1,
  owner: 'm0',
  payload: z.object({ id: z.string() }).strict(),
};

/** Événement inscrit au registre mais publié par un module qui ne possède pas le préfixe. */
const foreignPrefix: EventDef<{ id: string }> = {
  name: 'icsr.case.created',
  schemaVersion: 1,
  owner: 'm0',
  payload: z.object({ id: z.string() }).strict(),
};

/** Suite de contrat du bus d'événements. */
export function describeEventBusContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — EventBus (contrat)`, () => {
    let f: PlatformContractFixture;
    const payload = () => ({
      kind: 'product' as const,
      id: randomUUID() as UUID,
      changedPaths: ['brandName'],
    });

    beforeEach(async () => {
      f = await setup();
    });

    it('refuse un événement absent du registre', async () => {
      await expectRejection(
        f.transaction(f.context(['pv_head']), (t) =>
          f.events.publish(t, unregistered, { id: 'x' }),
        ),
      );
    });

    it('refuse un événement hors du préfixe de son émetteur', async () => {
      await expectRejection(
        f.transaction(f.context(['pv_head']), (t) =>
          f.events.publish(t, foreignPrefix, { id: 'x' }),
        ),
      );
    });

    it('REQ-M0-060 : refuse une charge utile non conforme sans renvoyer la valeur refusée', async () => {
      const err = await expectRejection(
        f.transaction(f.context(['pv_head']), (t) =>
          f.events.publish(t, coreReferentialUpdated, {
            ...payload(),
            patientName: PII_CANARY,
          } as never),
        ),
      );
      expect(errorText(err)).not.toContain(PII_CANARY);
      await expectRejection(
        f.transaction(f.context(['pv_head']), (t) =>
          f.events.publish(t, coreReferentialUpdated, {
            ...payload(),
            kind: 'not_a_kind',
          } as never),
        ),
      );
    });

    it('refuse une publication hors transaction', async () => {
      const ctx = f.context(['pv_head']);
      await expectRejection(f.events.publish(ctx as never, coreReferentialUpdated, payload()));
    });

    it('livre après validation, une seule fois par consommateur (idempotence), avec une enveloppe conforme', async () => {
      const received: EventEnvelope<string, unknown>[] = [];
      f.events.subscribe('m1.contract_referential_sync', coreReferentialUpdated, async (evt) => {
        received.push(evt);
      });
      const ctx = f.context(['pv_head']);
      const p = payload();
      const { eventId } = await f.transaction(ctx, (t) =>
        f.events.publish(t, coreReferentialUpdated, p),
      );
      await f.deliverEvents();
      await f.deliverEvents();
      expect(received).toHaveLength(1);
      const evt = received[0]!;
      expect(evt.id).toBe(eventId);
      expect(evt.name).toBe('core.referential.updated');
      expect(evt.schemaVersion).toBe(1);
      expect(evt.correlationId).toBe(ctx.correlationId);
      expect(evt.payload).toEqual(p);
      expect(evt.occurredAt).toMatch(/Z$/);
    });

    it("ne livre jamais un événement d'une transaction annulée (outbox)", async () => {
      const received: unknown[] = [];
      f.events.subscribe('m1.contract_rollback_probe', coreReferentialUpdated, async (evt) => {
        received.push(evt);
      });
      await expectRejection(
        f.transaction(f.context(['pv_head']), async (t) => {
          await f.events.publish(t, coreReferentialUpdated, payload());
          throw new Error('annulation synthétique');
        }),
      );
      await f.deliverEvents();
      expect(received).toHaveLength(0);
    });

    it("refuse l'abonnement d'un consommateur non déclaré au registre, ou de l'émetteur lui-même", () => {
      expect(() =>
        f.events.subscribe('m6.contract_undeclared', coreReferentialUpdated, async () => {}),
      ).toThrow();
      expect(() =>
        f.events.subscribe('m0.contract_self', coreReferentialUpdated, async () => {}),
      ).toThrow();
      expect(() =>
        f.events.subscribe('not a consumer', coreReferentialUpdated, async () => {}),
      ).toThrow();
    });
  });
}
