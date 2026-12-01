// Simulateur M6-13a : FDA ESG (centre HC) et Canada Vigilance sur la boucle locale ; MDN,
// accusé FDA, ACK Receipt HC, ACK E2B AA/AE/AR et scénarios d'erreur. Données synthétiques.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseAck } from '@biovigil/e2b';
import {
  buildAs2Message,
  buildMdn,
  generateTestIdentity,
  micMatches,
  parseAs2Message,
  parseMdn,
  parseSimulatedAck,
  type ParsedAs2Message,
} from '@biovigil/gateway';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { e2bBatchOf, startM6Simulator, type M6Simulator } from '../src/simulator.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');

describe('simulateur M6 (FDA ESG / HC / CVP)', () => {
  let sim: M6Simulator;
  let inbound: Server;
  const got: ParsedAs2Message[] = [];

  beforeAll(async () => {
    // Récepteur AS2 minimal de « BioVigil » : déchiffre, vérifie, renvoie un MDN signé.
    inbound = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const msg = parseAs2Message(
          { headers: req.headers, body: Buffer.concat(chunks) },
          { identity: biomed, partnerCertPem: simId.certPem },
        );
        got.push(msg);
        const mdn = buildMdn({
          originalMessageId: msg.messageId,
          from: 'BIOMED-SYNTH',
          to: msg.as2From,
          mic: msg.mic,
          signer: biomed,
        });
        res.writeHead(200, mdn.headers).end(mdn.body);
      });
    });
    await new Promise<void>((r) => inbound.listen(0, '127.0.0.1', r));
    const { port } = inbound.address() as AddressInfo;
    sim = await startM6Simulator({
      identity: simId,
      partnerCertPem: biomed.certPem,
      inboundUrl: `http://127.0.0.1:${port}/api/v1/m6/inbound/as2`,
      delayMs: 1,
    });
  });
  afterAll(async () => {
    await sim.close();
    await new Promise<void>((r) => inbound.close(() => r()));
  });
  beforeEach(() => {
    got.length = 0;
    sim.setScenario({ fda: 'ok', cvp: { ackCode: 'AA' } });
  });

  async function send(url: string, payload: Buffer, contentType: string) {
    const msg = buildAs2Message({
      as2From: 'BIOMED-SYNTH',
      as2To: 'FDA-ESG-SIM',
      signer: biomed,
      recipientCertPem: simId.certPem,
      payload,
      contentType,
      fileName: 'p123456.tar.gz',
      routingHeaders: { 'X-Cyclone-Center': 'HC' },
    });
    const res = await fetch(url, { method: 'POST', headers: msg.headers, body: msg.body });
    return {
      msg,
      res,
      body: Buffer.from(await res.arrayBuffer()),
      headers: Object.fromEntries(res.headers.entries()),
    };
  }

  it('@REQ-M6-008 FDA : MDN signé (MIC), accusé FDA (Core ID) puis ACK Receipt HC horodaté', async () => {
    sim.setScenario({ hcReceiptAt: '2026-12-04T22:00:05Z' });
    const { msg, res, body, headers } = await send(
      sim.fdaUrl,
      Buffer.from('SYNTH-TARGZ'),
      'application/gzip',
    );
    expect(res.status).toBe(200);
    const mdn = parseMdn({ headers, body }, simId.certPem);
    expect(mdn).toMatchObject({
      originalMessageId: msg.messageId,
      processed: true,
      signatureValid: true,
    });
    expect(micMatches(msg.mic, mdn.receivedMic)).toBe(true);
    await sim.idle();
    const acks = got.map((m) => parseSimulatedAck(m.payload.toString('utf8')));
    expect(acks.map((a) => a?.kind)).toEqual(['FDA-ACK', 'HC-ACK-RECEIPT']);
    expect(acks[0]?.fields['Original-Message-ID']).toBe(msg.messageId);
    expect(acks[1]?.fields['Core-ID']).toBe(acks[0]?.fields['Core-ID']);
    expect(acks[1]?.fields['Receipt-Timestamp']).toBe('2026-12-04T22:00:05Z');
    expect(got.every((m) => m.signatureValid && m.encrypted)).toBe(true);
    expect(sim.received.at(-1)?.payload.toString()).toBe('SYNTH-TARGZ');
  });

  it('scénarios d’erreur : sans MDN, MDN en erreur, sans ACK HC, rejet de validation, HTTP 503', async () => {
    sim.setScenario({ fda: 'no_mdn' });
    const a = await send(sim.fdaUrl, Buffer.from('x'), 'application/gzip');
    expect(a.res.status).toBe(200);
    expect(a.headers['content-type']).toContain('text/plain');
    sim.setScenario({ fda: 'mdn_error' });
    const b = await send(sim.fdaUrl, Buffer.from('x'), 'application/gzip');
    expect(parseMdn({ headers: b.headers, body: b.body }, simId.certPem).processed).toBe(false);
    sim.setScenario({ fda: 'no_hc_ack' });
    await send(sim.fdaUrl, Buffer.from('x'), 'application/gzip');
    await sim.idle();
    expect(got.map((m) => parseSimulatedAck(m.payload.toString())?.kind)).toEqual(['FDA-ACK']);
    got.length = 0;
    sim.setScenario({ fda: 'out_of_sequence' });
    await send(sim.fdaUrl, Buffer.from('x'), 'application/gzip');
    await sim.idle();
    const report = parseSimulatedAck(got.at(-1)?.payload.toString() ?? '');
    expect(report).toMatchObject({
      kind: 'HC-VALIDATION-REPORT',
      fields: { Error: 'A07 Sequence Numbering' },
    });
    sim.setScenario({ fda: 'http_503' });
    expect((await send(sim.fdaUrl, Buffer.from('x'), 'application/gzip')).res.status).toBe(503);
  });

  it('@REQ-M6-022 CVP : ACK E2B AA, AE, AR rapprochables du lot N.1.2', async () => {
    const xml =
      '<MCCI_IN200100UV01 xmlns="urn:hl7-org:v3"><id root="2.16.840.1.113883.3.989.2.1.3.22" extension="BIO-BATCH-SYNTH-1"/><sender><device><id extension="BIOMED-SYNTH"/></device></sender></MCCI_IN200100UV01>';
    expect(e2bBatchOf(xml)).toMatchObject({ batchNumber: 'BIO-BATCH-SYNTH-1', syntax: 'R3' });
    for (const code of ['AA', 'AE', 'AR'] as const) {
      got.length = 0;
      sim.setScenario({ cvp: { ackCode: code } });
      const { res } = await send(sim.cvpUrl, Buffer.from(xml), 'application/xml');
      expect(res.status).toBe(200);
      await sim.idle();
      const ack = parseAck(got[0]?.payload.toString('utf8') ?? '');
      expect(ack.issues).toEqual([]);
      expect(ack.ack).toMatchObject({ batchCode: code, ackedBatchNumber: 'BIO-BATCH-SYNTH-1' });
    }
    got.length = 0;
    sim.setScenario({ cvp: { ackCode: 'AA', noAck: true } });
    await send(sim.cvpUrl, Buffer.from(xml), 'application/xml');
    await sim.idle();
    expect(got).toHaveLength(0);
  });

  it('refuse un récepteur hors boucle locale (aucune URL réelle)', async () => {
    expect(() => sim.setInboundUrl('https://cvp.hc-sc.gc.ca/as2')).toThrow();
    const health = await fetch(`${sim.url}/_sim/health`);
    expect(((await health.json()) as { status: string }).status).toBe('ok');
  });
});
