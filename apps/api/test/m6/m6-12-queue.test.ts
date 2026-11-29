// M6-12 : file d'envoi — une transmission en vol par dossier (REQ-M6-010), reprises limitées au
// transport et aucun renvoi après MDN (REQ-M6-011), idempotence, intégrité (REQ-M6-036/037),
// support physique au-delà de 10 Go (REQ-M6-012). Données 100 % synthétiques.
import { As2TransportError } from '@biovigil/gateway';
import { beforeEach, describe, expect, it } from 'vitest';
import type { M6ModuleOptions } from '../../src/m6-submissions/common/options.js';
import {
  FakeAs2Transport,
  seedDossier,
  seedSignedPackage,
} from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const SANDBOX: M6ModuleOptions = {
  sandbox: {
    enabled: true,
    endpoints: {
      CESG_AS2: { url: 'http://127.0.0.1:4080/fda/as2', as2From: 'BIOMED-SYNTH', as2To: 'FDA-SIM' },
    },
  },
};

async function rejects(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as { code: string; i18nKey: string; details: Record<string, unknown> };
  }
  throw new Error('rejet attendu');
}

describe('M6-12 — file d’envoi', () => {
  let t: M6TestBed;
  let transport: FakeAs2Transport;
  const ra = () => t.as('regulatory_affairs');

  beforeEach(async () => {
    transport = new FakeAs2Transport();
    t = createM6TestBed('2026-12-04T15:00:00Z', { options: SANDBOX, transport });
    await t.enrollments.seedDefaults(t.system());
  });

  it('@REQ-M6-010 Scénario: Une seule transaction en vol par dossier', async () => {
    // Étant donné le dossier "e123456" avec une transmission au statut "mdn_received"
    const dossier = await seedDossier(t, 'e123456');
    const s3 = await seedSignedPackage(t, { dossier, sequence: '0003' });
    const q3 = await t.transmissions.queue(
      ra(),
      s3.pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    expect(await t.transmissions.dispatch(q3.transmission.id)).toMatchObject({ kind: 'sent' });
    await t.core.transactions.run(t.system(), async (tctx) => {
      const row = (await t.store.getTransmission(q3.transmission.id))!;
      await t.store.updateTransmission(tctx, { ...row, status: 'mdn_received' });
    });
    // Quand un utilisateur met en file la séquence "0004" du même dossier
    const s4 = await seedSignedPackage(t, { dossier, sequence: '0004' });
    const q4 = await t.transmissions.queue(
      ra(),
      s4.pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    // Alors la transmission reste "queued"
    expect(await t.transmissions.dispatch(q4.transmission.id)).toMatchObject({
      kind: 'deferred',
      blockedBy: q3.transmission.id,
    });
    expect((await t.store.getTransmission(q4.transmission.id))!.status).toBe('queued');
    expect(transport.sent).toHaveLength(1);
    // Et elle ne part qu'après l'ACK Receipt de la séquence "0003"
    await t.core.transactions.run(t.system(), async (tctx) => {
      const row = (await t.store.getTransmission(q3.transmission.id))!;
      await t.store.updateTransmission(tctx, {
        ...row,
        status: 'accepted',
        hcOfficialReceiptAt: t.clock.now(),
      });
    });
    expect((await t.transmissions.listDispatchable()).map((c) => c.transmissionId)).toEqual([
      q4.transmission.id,
    ]);
    expect(await t.transmissions.dispatch(q4.transmission.id)).toMatchObject({ kind: 'sent' });
    expect(transport.sent).toHaveLength(2);
  });

  it('idempotence : une seconde mise en file rend la même transmission', async () => {
    const { pkg } = await seedSignedPackage(t);
    const a = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    const b = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    expect(b.replayed).toBe(true);
    expect(b.transmission.id).toBe(a.transmission.id);
    expect(
      t.core.events.published().filter((e) => e.name === 'submission.transmission.queued'),
    ).toHaveLength(1);
  });

  it('@REQ-M6-011 reprises du transport : au plus 3, délai exponentiel, même clé et même paquet', async () => {
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    for (let i = 0; i < 4; i++)
      transport.script.push(new As2TransportError('AS2_CONNECTION_REFUSED', true));
    const delays: number[] = [];
    let outcome = await t.transmissions.dispatch(q.transmission.id);
    while (outcome.kind === 'retry') {
      const due = Date.parse(outcome.nextRetryAt);
      delays.push(due - t.clock.now().getTime());
      // Pas encore due : rien à faire.
      expect(await t.transmissions.dispatch(q.transmission.id)).toMatchObject({ kind: 'skipped' });
      t.clock.set(new Date(due));
      outcome = await t.transmissions.dispatch(q.transmission.id);
    }
    expect(delays).toEqual([60_000, 240_000, 960_000]);
    expect(outcome).toMatchObject({ kind: 'failed', errorCode: 'AS2_CONNECTION_REFUSED' });
    const row = (await t.store.getTransmission(q.transmission.id))!;
    expect(row.status).toBe('failed_transport');
    expect(row.attempt).toBe(4);
    expect(row.idempotencyKey).toBe(q.transmission.idempotencyKey);
    expect(transport.sent).toHaveLength(4);
    expect(
      transport.sent.every((s) => s.payload.length === transport.sent[0]!.payload.length),
    ).toBe(true);
    expect(t.core.events.published().map((e) => e.name)).toContain(
      'submission.transmission.failed',
    );
    expect(await t.transmissions.listDispatchable()).toEqual([]);
  });

  it('@REQ-M6-011 erreur non reprenable : échec immédiat, aucune reprise', async () => {
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    transport.script.push(new As2TransportError('AS2_HTTP_400', false));
    expect(await t.transmissions.dispatch(q.transmission.id)).toMatchObject({ kind: 'failed' });
    expect(transport.sent).toHaveLength(1);
  });

  it('@REQ-M6-011 Scénario: Pas de renvoi automatique sans accusé', async () => {
    // Étant donné une transmission au statut "mdn_received" depuis 5 heures ouvrables
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    await t.transmissions.dispatch(q.transmission.id);
    await t.core.transactions.run(t.system(), async (tctx) => {
      const row = (await t.store.getTransmission(q.transmission.id))!;
      await t.store.updateTransmission(tctx, { ...row, status: 'mdn_received' });
    });
    t.clock.set(new Date('2026-12-04T20:00:01Z'));
    // Quand la règle M6_CESG_HC_ACK_OVERDUE s'exécute
    const created = await t.transmissions.checkOverdue();
    // Alors une tâche "Écrire à hc.cesg-pcde.sc@canada.ca" est créée pour regulatory_affairs
    expect(created).toEqual([
      { transmissionId: q.transmission.id, taskType: 'm6.cesg.contact_hc' },
    ]);
    // Et aucune nouvelle transmission n'est créée (ni renvoi)
    expect(await t.store.listTransmissions({})).toHaveLength(1);
    expect(await t.transmissions.dispatch(q.transmission.id)).toMatchObject({ kind: 'skipped' });
    expect(transport.sent).toHaveLength(1);
    expect(await t.transmissions.checkOverdue()).toEqual([]);
  });

  it('MDN en retard : tâche « ESG Help Desk », pas de renvoi', async () => {
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    await t.transmissions.dispatch(q.transmission.id);
    t.clock.set(new Date('2026-12-04T16:00:01Z'));
    expect(await t.transmissions.checkOverdue()).toEqual([
      { transmissionId: q.transmission.id, taskType: 'm6.fda.contact_esg_helpdesk' },
    ]);
  });

  it('§11.1 sans bac à sable ni barrière levée : mode paquet (`manual_pending`) et tâche', async () => {
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(ra(), pkg.id, {
      channel: 'CESG_AS2',
      environment: 'production',
    });
    expect(q.transmission.mode).toBe('package');
    expect(q.directModeGate.allowed).toBe(false);
    expect(await t.transmissions.dispatch(q.transmission.id)).toMatchObject({ kind: 'manual' });
    expect((await t.store.getTransmission(q.transmission.id))!.status).toBe('manual_pending');
    expect(transport.sent).toHaveLength(0);
    const err = await rejects(
      t.transmissions.queue(
        ra(),
        pkg.id,
        { channel: 'CESG_AS2', environment: 'production' },
        { sandbox: true },
      ),
    );
    expect(err.details.reason).toBe('DIRECT_MODE_BLOCKED');
  });

  it('@REQ-M6-036 @REQ-M6-037 Scénario: Intégrité et conservation de la preuve', async () => {
    // Étant donné un paquet signé
    const { pkg } = await seedSignedPackage(t);
    // Quand un octet du fichier stocké diffère du manifeste
    const other = await t.core.storage.put(t.system(), {
      bytes: new TextEncoder().encode('ALTÉRÉ'),
      mime: 'application/gzip',
      filename: 'paquet.tar.gz',
    });
    (t.store as unknown as { t: { packages: Map<string, { tarGzRef: string }> } }).t.packages.get(
      pkg.id,
    )!.tarGzRef = other.fileId;
    // Alors la mise en file est bloquée avec l'erreur "m6.errors.hash_mismatch"
    const err = await rejects(
      t.transmissions.queue(
        ra(),
        pkg.id,
        { channel: 'CESG_AS2', environment: 'test' },
        { sandbox: true },
      ),
    );
    expect(err.i18nKey).toBe('m6.errors.hash_mismatch');
    expect(err.code).toBe('HASH_MISMATCH');
    // Et l'événement est audité
    expect(
      t.core.audit.all().some((e) => e.entityId === pkg.id && e.action === 'status_change'),
    ).toBe(true);
    expect(await t.store.listTransmissions({})).toHaveLength(0);
  });

  it('@REQ-M6-012 Scénario: Paquet de plus de 10 Go', async () => {
    // Étant donné un paquet de 10,5 Go
    const { pkg } = await seedSignedPackage(t, { totalBytes: 10.5 * 1024 ** 3 });
    // Quand l'utilisateur demande l'envoi par le CESG
    const err = await rejects(
      t.transmissions.queue(ra(), pkg.id, { channel: 'CESG_USP', environment: 'production' }),
    );
    // Alors l'envoi est refusé et le canal "physical_media" est proposé
    expect(err.details.reason).toBe('CHANNEL_NOT_ALLOWED');
    expect(err.details.proposedChannel).toBe('physical_media');
  });

  it('annulation motivée (audit, événement) ; un paquet non signé ne part pas', async () => {
    const { pkg } = await seedSignedPackage(t);
    const q = await t.transmissions.queue(
      ra(),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    const c = await t.transmissions.cancel(
      t.as('pv_head'),
      q.transmission.id,
      'Erreur de canal (synthétique)',
    );
    expect(c.status).toBe('cancelled');
    expect(t.core.events.published().map((e) => e.name)).toContain(
      'submission.transmission.cancelled',
    );
    expect(
      (await rejects(t.transmissions.cancel(t.as('pv_head'), q.transmission.id, 'x'))).details
        .reason,
    ).toBe('TRANSMISSION_INVALID_STATE');
  });
});
