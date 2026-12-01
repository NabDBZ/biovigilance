// M6-13 : transport AS2 de dev (S/MIME signé et chiffré, MDN) et récepteur
// `/api/v1/m6/inbound/as2` — aller-retour complet contre le simulateur local (bac à sable,
// aucune transmission réelle). REQ-M6-006, REQ-M6-008, REQ-M6-009, REQ-M6-011, REQ-M6-037.
import { NodeDevAs2Transport, generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { M6ModuleOptions } from '../../src/m6-submissions/common/options.js';
import { seedDossier, seedSignedPackage } from '../../src/m6-submissions/test-support/fixtures.js';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');

describe('M6-13 — AS2 contre le simulateur (bac à sable)', () => {
  let sim: M6Simulator;
  let app: M6TestApp;
  let t: M6TestBed;
  let options: M6ModuleOptions;

  beforeAll(async () => {
    sim = await startM6Simulator({ identity: simId, partnerCertPem: biomed.certPem, delayMs: 1 });
    const transport = new NodeDevAs2Transport({
      as2Id: 'BIOMED-SYNTH',
      identity: biomed,
      partners: { 'FDA-ESG-SIM': simId.certPem, 'HC-CVP-SIM': simId.certPem },
    });
    options = {
      sandbox: {
        enabled: true,
        endpoints: {
          CESG_AS2: {
            url: sim.fdaUrl,
            as2From: 'BIOMED-SYNTH',
            as2To: 'FDA-ESG-SIM',
            routingHeaders: { 'X-Cyclone-Center': 'HC', 'X-Cyclone-Submission-Type': 'SYNTH' },
          },
        },
      },
    };
    t = createM6TestBed('2026-12-04T21:00:00Z', { options, transport });
    await t.enrollments.seedDefaults(t.system());
    app = await startM6TestApp(t, transport);
    sim.setInboundUrl(`${app.url}/api/v1/m6/inbound/as2`);
  });
  afterAll(async () => {
    await sim?.close();
    await app?.close();
  });

  async function queued(dossierCode: string) {
    const dossier = await seedDossier(t, dossierCode, 'non_ectd');
    const { pkg, payload } = await seedSignedPackage(t, { dossier });
    const q = await t.transmissions.queue(
      t.as('regulatory_affairs'),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    return { tx: q.transmission, payload };
  }

  it('@REQ-M6-006 @REQ-M6-008 @REQ-M6-009 aller-retour : MDN synchrone, accusé FDA, ACK Receipt HC', async () => {
    sim.setScenario({ fda: 'ok', hcReceiptAt: '2026-12-04T22:00:05Z' });
    const { tx, payload } = await queued('p100001');
    expect(await t.transmissions.dispatch(tx.id)).toMatchObject({ kind: 'sent' });
    // Le simulateur a reçu la charge utile intacte (déchiffrée, signature vérifiée).
    const got = sim.received.at(-1)!;
    expect(got.signatureValid).toBe(true);
    expect(got.payload.equals(Buffer.from(payload))).toBe(true);
    expect((await t.store.getTransmission(tx.id))!.status).toBe('mdn_received');
    await sim.idle();
    const done = (await t.store.getTransmission(tx.id))!;
    expect(done.status).toBe('hc_receipt_received');
    expect(done.coreId).toMatch(/^SIM-CORE-/);
    expect(done.hcOfficialReceiptAt?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    expect(done.deemedReceiptDate).toBe('2026-12-07');
    const types = (await t.store.listAcknowledgements(tx.id)).map((a) => a.type);
    expect(types).toEqual(['as2_mdn', 'fda_ack', 'hc_ack_receipt']);
    const names = t.core.events.published().map((e) => e.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'submission.transmission.queued',
        'submission.transmission.sent',
        'submission.ack.received',
        'submission.receipt.confirmed',
      ]),
    );
    expect(sim.events.filter((e) => e.kind === 'delivery_error')).toEqual([]);
  });

  it('MDN asynchrone reçu sur le récepteur', async () => {
    sim.setScenario({ fda: 'no_fda_ack' });
    options.sandbox!.asyncMdnUrl = `${app.url}/api/v1/m6/inbound/as2`;
    try {
      const { tx } = await queued('p100002');
      await t.transmissions.dispatch(tx.id);
      expect((await t.store.getTransmission(tx.id))!.status).toBe('sent_awaiting_mdn');
      await sim.idle();
      expect((await t.store.getTransmission(tx.id))!.status).toBe('mdn_received');
    } finally {
      delete options.sandbox!.asyncMdnUrl;
    }
  });

  it('@REQ-M6-011 HTTP 503 : reprise du transport ; MDN absent : aucun renvoi', async () => {
    sim.setScenario({ fda: 'http_503' });
    const a = await queued('p100003');
    expect(await t.transmissions.dispatch(a.tx.id)).toMatchObject({
      kind: 'retry',
      errorCode: 'AS2_HTTP_503',
    });
    sim.setScenario({ fda: 'no_mdn' });
    const b = await queued('p100004');
    expect(await t.transmissions.dispatch(b.tx.id)).toMatchObject({ kind: 'sent' });
    expect((await t.store.getTransmission(b.tx.id))!.status).toBe('sent_awaiting_mdn');
    expect(await t.transmissions.dispatch(b.tx.id)).toMatchObject({ kind: 'skipped' });
  });

  it('récepteur : message d’un partenaire inconnu ou illisible refusé (400), sans transition', async () => {
    const res = await fetch(`${app.url}/api/v1/m6/inbound/as2`, {
      method: 'POST',
      headers: {
        'content-type': 'application/pkcs7-mime',
        'as2-from': 'INCONNU',
        'as2-to': 'BIOMED-SYNTH',
      },
      body: Buffer.from('pas du CMS'),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { details: { reason: string } } };
    expect(body.error.details.reason).toBe('AS2_SIGNATURE_INVALID');
  });

  it('la doublure refuse toute URL hors du simulateur local', async () => {
    const transport = new NodeDevAs2Transport({
      as2Id: 'B',
      identity: biomed,
      partners: { X: simId.certPem },
    });
    await expect(
      transport.send({
        endpointUrl: 'https://esg.fda.gov:4080/as2',
        as2From: 'B',
        as2To: 'X',
        subject: 's',
        payload: Buffer.from('x'),
        contentType: 'application/gzip',
        fileName: 'x.tar.gz',
      }),
    ).rejects.toMatchObject({ code: 'AS2_ENDPOINT_REFUSED', retryable: false });
  });
});
