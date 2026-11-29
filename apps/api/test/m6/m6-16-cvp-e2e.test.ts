// M6-16 — chaîne de la démo D2 de bout en bout sur le simulateur (bac à sable, aucune
// transmission réelle) : demande de soumission E2B par le compte de service de M1 (HTTP) →
// paquet scellé par hachage (INT-04) → envoi AS2 vers Canada Vigilance → MDN → ACK E2B
// AA / AE / AR → événements (INT-03). REQ-M6-022, REQ-M6-023, REQ-M6-025, REQ-M6-008.
import type { UUID } from '@biovigil/contracts';
import { NodeDevAs2Transport, generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
const M1_SERVICE = JSON.stringify({
  kind: 'service',
  roles: ['svc_m1_icsr'],
  permissions: ['m6.submission.request', 'm6.submission.read'],
});

/** Message E2B R3 synthétique (en-tête seulement : aucune donnée clinique). */
function e2bXml(batch: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><MCCI_IN200100UV01 xmlns="urn:hl7-org:v3" ITSVersion="XML_1.0"><id root="2.16.840.1.113883.3.989.2.1.3.22" extension="${batch}"/><creationTime value="20261204150000+0000"/><sender><device><id extension="BIOMED-SYNTH"/></device></sender></MCCI_IN200100UV01>`;
}

describe('M6-16 — E2B vers Canada Vigilance, de bout en bout (démo D2)', () => {
  let sim: M6Simulator;
  let app: M6TestApp;
  let t: M6TestBed;

  beforeAll(async () => {
    sim = await startM6Simulator({ identity: simId, partnerCertPem: biomed.certPem, delayMs: 1 });
    const transport = new NodeDevAs2Transport({
      as2Id: 'BIOMED-SYNTH',
      identity: biomed,
      partners: { 'HC-CVP-SIM': simId.certPem },
    });
    t = createM6TestBed('2026-12-04T15:00:00Z', {
      transport,
      options: {
        sandbox: {
          enabled: true,
          endpoints: { CVP_AS2: { url: sim.cvpUrl, as2From: 'BIOMED-SYNTH', as2To: 'HC-CVP-SIM' } },
        },
      },
    });
    await t.enrollments.seedDefaults(t.system());
    app = await startM6TestApp(t, transport);
    sim.setInboundUrl(`${app.url}/api/v1/m6/inbound/as2`);
  });
  afterAll(async () => {
    await sim?.close();
    await app?.close();
  });

  /** M1 : message E2B approuvé et signature `submitted` du pv_head (INT-04). */
  async function m1Message(batch: string) {
    const xml = e2bXml(batch);
    const docId = await t.documents.add({
      bytes: new TextEncoder().encode(xml),
      filename: 'icsr.xml',
      mime: 'application/xml',
    });
    const icsrMessageId = (await t.documents.add({
      bytes: new Uint8Array([0]),
      filename: 'x',
      mime: 'x',
    })) as UUID;
    const pvHead = t.as('pv_head');
    const challenge = await t.biz.esign.createChallenge(pvHead, {
      target: {
        kind: 'entity_snapshot',
        entity: { module: 'm6', type: 'submission', id: icsrMessageId },
        snapshot: { icsrMessageId, batch },
      },
      meaning: 'submitted',
    });
    const idToken = t.biz.oidc.issueIdToken({
      sub: pvHead.actor.id,
      nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
    });
    const signature = await t.biz.esign.sign(pvHead, {
      challengeId: challenge.challengeId,
      idToken,
    });
    return { xml, docId, icsrMessageId, signatureId: signature.id };
  }

  async function post(body: unknown) {
    const res = await fetch(`${app.url}/api/v1/m6/submissions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-actor': M1_SERVICE },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      body: (await res.json()) as {
        deliveryMode: string;
        replayed: boolean;
        directModeGate: { allowed: boolean; missing: string[] };
        submission: { id: string };
      },
    };
  }

  async function chain(code: 'AA' | 'AE' | 'AR', batch: string) {
    sim.setScenario({ cvp: { ackCode: code }, e2bAckAt: '2026-12-04T22:00:05Z' });
    const m = await m1Message(batch);
    const request = {
      sourceModule: 'm1',
      sourceRef: `icsr-message:${m.icsrMessageId}`,
      authority: 'HC_CV',
      channelHint: 'CVP_AS2',
      documentVersionIds: [m.docId],
      icsrMessageId: m.icsrMessageId,
      submittedSignatureId: m.signatureId,
    };
    // 1. Demande de soumission (INT-02) : compte de service M1, mode paquet seul actif.
    const created = await post(request);
    expect(created.status).toBe(201);
    expect(created.body.deliveryMode).toBe('package');
    expect(created.body.directModeGate.allowed).toBe(false);
    expect(created.body.directModeGate.missing).toContain('enrollment_in_production');
    const submissionId = created.body.submission.id as UUID;
    // Idempotence sur sourceModule + sourceRef.
    const replay = await post(request);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    // 2. Paquet E2B scellé par hachage : la signature M1 vaut pour la Submission (INT-04).
    const pvHead = t.as('pv_head');
    const tx = await t.cvp.send(pvHead, submissionId, { sandbox: true });
    const pkg = (await t.store.listPackages(submissionId)).at(-1)!;
    expect(pkg).toMatchObject({ status: 'signed', signatureId: m.signatureId, fileCount: 1 });
    expect(tx).toMatchObject({
      channel: 'CVP_AS2',
      mode: 'direct',
      environment: 'test',
      e2bBatchNumber: batch,
    });
    // 3. Envoi AS2 (bac à sable) → MDN synchrone.
    expect(await t.transmissions.dispatch(tx.id)).toMatchObject({ kind: 'sent' });
    expect(sim.received.at(-1)!.payload.toString('utf8')).toBe(m.xml);
    expect((await t.store.getTransmission(tx.id))!.status).toBe('mdn_received');
    // 4. ACK E2B asynchrone reçu sur /inbound/as2 et analysé par @biovigil/e2b.
    await sim.idle();
    const final = (await t.store.getTransmission(tx.id))!;
    const events = t.core.events.published().filter((e) => {
      const p = e.payload as { submissionId?: string; transmissionId?: string };
      return p.submissionId === submissionId || p.transmissionId === tx.id;
    });
    return { submissionId, tx: final, events, m };
  }

  it('@REQ-M6-022 @REQ-M6-008 ACK AA : accepted, submission.e2b.ack_received et submission.receipt.confirmed', async () => {
    const { submissionId, tx, events, m } = await chain('AA', 'BIO-BATCH-D2-AA');
    expect(tx.status).toBe('accepted');
    expect(tx.hcOfficialReceiptAt?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    expect(events.map((e) => e.name)).toEqual(
      expect.arrayContaining([
        'submission.request.received',
        'submission.package.signed',
        'submission.transmission.queued',
        'submission.transmission.sent',
        'submission.ack.received',
        'submission.e2b.ack_received',
        'submission.receipt.confirmed',
      ]),
    );
    const e2b = events.find((e) => e.name === 'submission.e2b.ack_received')!;
    expect(e2b.payload).toMatchObject({
      icsrMessageId: m.icsrMessageId,
      ackCode: 'AA',
      hcOfficialReceiptAt: '2026-12-04T22:00:05.000Z',
    });
    // INT-03 : l'appelant (M1, propriétaire de l'échéance) fait ensuite markMet avec cette preuve.
    const receipt = events.find((e) => e.name === 'submission.receipt.confirmed')!;
    expect(receipt.payload).toMatchObject({
      submissionId,
      transmissionId: tx.id,
      sourceModule: 'm1',
      sourceRef: `icsr-message:${m.icsrMessageId}`,
      hcOfficialReceiptAt: '2026-12-04T22:00:05.000Z',
      deemedReceiptDate: '2026-12-07',
      channel: 'CVP_AS2',
    });
    // Aucune donnée E2B ni PII dans les charges utiles.
    expect(JSON.stringify(events.map((e) => e.payload))).not.toContain('MCCI_IN200100UV01');
    // Lecture HTTP de la soumission.
    const res = await fetch(`${app.url}/api/v1/m6/submissions/${submissionId}`, {
      headers: { 'x-test-actor': M1_SERVICE },
    });
    const view = (await res.json()) as {
      status: string;
      latestTransmissionStatus: string;
      hcOfficialReceiptAt: string;
    };
    expect(view).toMatchObject({
      status: 'acknowledged',
      latestTransmissionStatus: 'accepted',
      hcOfficialReceiptAt: '2026-12-04T22:00:05.000Z',
    });
    // Aucune signature `submitted` créée par M6 (une seule par Submission, INT-04).
    expect(
      t.core.audit.all().filter((a) => a.action === 'sign' && a.entityType === 'signature'),
    ).toHaveLength(1);
  });

  for (const code of ['AE', 'AR'] as const) {
    it(`@REQ-M6-022 ACK ${code} : rejected, submission.e2b.ack_received (M1 émet icsr.message.rejected), pas de receipt.confirmed`, async () => {
      const { submissionId, tx, events } = await chain(code, `BIO-BATCH-D2-${code}`);
      expect(tx.status).toBe('rejected');
      expect(tx.lastErrorCode).toBe(`E2B_${code}`);
      const names = events.map((e) => e.name);
      expect(names).toContain('submission.e2b.ack_received');
      expect(names).not.toContain('submission.receipt.confirmed');
      expect(events.find((e) => e.name === 'submission.e2b.ack_received')!.payload).toMatchObject({
        ackCode: code,
      });
      expect((await t.store.getSubmission(submissionId))!.status).toBe('rejected');
    });
  }

  it('INT-02 : un compte de service d’un autre module est refusé (403)', async () => {
    const m = await m1Message('BIO-BATCH-D2-403');
    const res = await fetch(`${app.url}/api/v1/m6/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-actor': JSON.stringify({
          kind: 'service',
          roles: ['svc_m4_supply'],
          permissions: ['m6.submission.request'],
        }),
      },
      body: JSON.stringify({
        sourceModule: 'm1',
        sourceRef: 'icsr-message:autre',
        authority: 'HC_CV',
        documentVersionIds: [m.docId],
      }),
    });
    expect(res.status).toBe(403);
    expect(
      ((await res.json()) as { error: { details: { reason: string } } }).error.details.reason,
    ).toBe('SOURCE_MODULE_MISMATCH');
    const anon = await fetch(`${app.url}/api/v1/m6/submissions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(anon.status).toBe(401);
  });
});
