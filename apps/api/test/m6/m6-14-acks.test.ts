// M6-14 : accusés et transitions — MDN, accusé FDA, ACK Receipt HC (heure officielle et jour
// réputé, REQ-M6-008/009), rapport d'échec (REQ-M6-014), ACK E2B AA/AE/AR (REQ-M6-022),
// rapprochement manuel, conservation WORM (REQ-M6-036). Données 100 % synthétiques.
import { buildSimulatedAck } from '@biovigil/gateway';
import { serializeAckR3 } from '@biovigil/e2b';
import { beforeEach, describe, expect, it } from 'vitest';
import type { M6ModuleOptions } from '../../src/m6-submissions/common/options.js';
import type { TransmissionRow } from '../../src/m6-submissions/store/model.js';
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

const txt = (s: string) => Buffer.from(s, 'utf8');

describe('M6-14 — accusés', () => {
  let t: M6TestBed;
  let transport: FakeAs2Transport;

  beforeEach(async () => {
    transport = new FakeAs2Transport();
    t = createM6TestBed('2026-12-04T21:00:00Z', { options: SANDBOX, transport });
    await t.enrollments.seedDefaults(t.system());
  });

  async function sent(): Promise<TransmissionRow> {
    const dossier = await seedDossier(t, 'p123456', 'non_ectd');
    const { pkg } = await seedSignedPackage(t, { dossier });
    const q = await t.transmissions.queue(
      t.as('regulatory_affairs'),
      pkg.id,
      { channel: 'CESG_AS2', environment: 'test' },
      { sandbox: true },
    );
    await t.transmissions.dispatch(q.transmission.id);
    return (await t.store.getTransmission(q.transmission.id))!;
  }

  async function toGatewayAck(): Promise<TransmissionRow> {
    const tx = await sent();
    await t.acks.ingestMdn(
      t.system(),
      {
        originalMessageId: tx.messageId!,
        disposition: 'processed',
        processed: true,
        receivedMic: tx.mic,
        signatureValid: true,
      },
      txt('MDN'),
    );
    await t.acks.ingestPayload(t.system(), {
      payload: txt(
        buildSimulatedAck('FDA-ACK', {
          'Original-Message-ID': tx.messageId!,
          'Core-ID': 'SIM-CORE-1',
        }),
      ),
    });
    return (await t.store.getTransmission(tx.id))!;
  }

  it('MDN signé et MIC conforme : mdn_received ; accusé FDA : gateway_ack (Core ID)', async () => {
    const tx = await toGatewayAck();
    expect(tx.status).toBe('gateway_ack');
    expect(tx.coreId).toBe('SIM-CORE-1');
    const acks = await t.store.listAcknowledgements(tx.id);
    expect(acks.map((a) => [a.type, a.matchMethod])).toEqual([
      ['as2_mdn', 'message_id'],
      ['fda_ack', 'message_id'],
    ]);
    expect(
      t.core.events.published().filter((e) => e.name === 'submission.ack.received'),
    ).toHaveLength(2);
  });

  it('MDN dont le MIC diffère : pas de transition ; MDN en erreur : échec sans reprise', async () => {
    const tx = await sent();
    await t.acks.ingestMdn(
      t.system(),
      {
        originalMessageId: tx.messageId!,
        disposition: 'processed',
        processed: true,
        receivedMic: 'faux, sha-256',
        signatureValid: true,
      },
      txt('MDN'),
    );
    expect((await t.store.getTransmission(tx.id))!).toMatchObject({
      status: 'sent_awaiting_mdn',
      lastErrorCode: 'MDN_MIC_MISMATCH',
    });
    await t.acks.ingestMdn(
      t.system(),
      {
        originalMessageId: tx.messageId!,
        disposition: 'processed/error: decryption-failed',
        processed: false,
        signatureValid: true,
      },
      txt('MDN'),
    );
    const failed = (await t.store.getTransmission(tx.id))!;
    expect(failed).toMatchObject({ status: 'failed_transport', lastErrorCode: 'MDN_ERROR' });
    expect(failed.nextRetryAt).toBeUndefined();
    expect(await t.transmissions.listDispatchable()).toEqual([]);
  });

  it('@REQ-M6-008 @REQ-M6-009 Scénario: L’ACK Receipt de Santé Canada fixe la date officielle de réception', async () => {
    // Étant donné une transmission CESG au statut "gateway_ack"
    const tx = await toGatewayAck();
    // Quand le simulateur envoie un ACK Receipt horodaté "2026-12-04T17:00:05-05:00"
    const r = await t.acks.ingestPayload(t.system(), {
      payload: txt(
        buildSimulatedAck('HC-ACK-RECEIPT', {
          'Core-ID': 'SIM-CORE-1',
          'Receipt-Timestamp': '2026-12-04T17:00:05-05:00',
        }),
      ),
    });
    // Alors la transmission passe à "hc_receipt_received"
    expect(r.transmission?.status).toBe('hc_receipt_received');
    // Et hcOfficialReceiptAt vaut "2026-12-04T22:00:05Z"
    expect(r.transmission?.hcOfficialReceiptAt?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    // Et deemedReceiptDate vaut "2026-12-07"
    expect(r.transmission?.deemedReceiptDate).toBe('2026-12-07');
    const confirmed = t.core.events
      .published()
      .find((e) => e.name === 'submission.receipt.confirmed');
    expect(confirmed?.payload).toMatchObject({
      transmissionId: tx.id,
      hcOfficialReceiptAt: '2026-12-04T22:00:05.000Z',
      deemedReceiptDate: '2026-12-07',
      channel: 'CESG_AS2',
    });
    expect((await t.store.getSubmission(tx.submissionId))!.status).toBe('acknowledged');
  });

  it('@REQ-M6-014 Scénario: Rapprochement d’un rapport d’échec de validation reçu par courriel', async () => {
    // Étant donné une transmission "hc_receipt_received" pour le dossier "p123456"
    const tx = await toGatewayAck();
    await t.acks.ingestPayload(t.system(), {
      payload: txt(
        buildSimulatedAck('HC-ACK-RECEIPT', {
          'Core-ID': 'SIM-CORE-1',
          'Receipt-Timestamp': '2026-12-04T15:00:00-05:00',
        }),
      ),
    });
    // Quand regulatory_affairs importe le courriel de rapport d'échec et le rapproche
    const report = await t.core.storage.put(t.system(), {
      bytes: txt(
        'From: ereview@exemple.test\r\nSubject: SYNTH validation report\r\n\r\nPDF joint (synthétique)',
      ),
      mime: 'message/rfc822',
      filename: 'rapport.eml',
    });
    const imported = await t.acks.importFile(
      t.as('regulatory_affairs'),
      report,
      'hc_validation_report',
    );
    expect(imported.ack.transmissionId).toBeUndefined();
    expect(imported.proposedTransmissionIds).toContain(tx.id);
    const matched = await t.acks.match(t.as('regulatory_affairs'), imported.ack.id, {
      transmissionId: tx.id,
      reason: 'Rapport reçu par courriel (synthétique)',
    });
    // Alors la transmission passe à "hc_validation_failed"
    expect(matched.transmission?.status).toBe('hc_validation_failed');
    expect(matched.ack.matchMethod).toBe('manual');
    // Et une nouvelle version du paquet est créée au statut "draft"
    const packages = await t.store.listPackages(tx.submissionId);
    expect(packages.map((p) => [p.packageVersion, p.status])).toEqual([
      [1, 'superseded'],
      [2, 'draft'],
    ]);
    expect(t.core.events.published().map((e) => e.name)).toContain(
      'submission.hc.validation_rejected',
    );
  });

  it('@REQ-M6-036 le brut de chaque accusé est conservé en WORM avec son condensé', async () => {
    const tx = await toGatewayAck();
    const [mdn] = await t.store.listAcknowledgements(tx.id);
    const stored = await t.core.storage.get(t.system(), mdn!.rawRef as never);
    expect(stored.sha256).toBe(mdn!.rawSha256);
  });

  for (const code of ['AA', 'AE', 'AR'] as const) {
    it(`@REQ-M6-022 ACK E2B ${code} : ${code === 'AA' ? 'accepted + receipt.confirmed' : 'rejected'} ; submission.e2b.ack_received vers M1`, async () => {
      const tx = await sent();
      // Message E2B : lot N.1.2 et demande M1 (INT-04) simulés.
      await t.core.transactions.run(t.system(), async (tctx) => {
        await t.store.updateTransmission(tctx, {
          ...tx,
          channel: 'CVP_AS2',
          status: 'mdn_received',
          e2bBatchNumber: 'BIO-BATCH-SYNTH-9',
        });
        await t.store.insertRequest(tctx, {
          id: '019acb00-0000-7000-9000-00000000a001' as never,
          submissionId: tx.submissionId,
          sourceModule: 'm1',
          sourceRef: 'icsr-message:synth-9',
          requestSha256: 'a'.repeat(64),
          icsrMessageId: '019acb00-0000-7000-9000-00000000e2b9' as never,
          submittedSignatureId: '019acb00-0000-7000-9000-00000000519a' as never,
          deliveryMode: 'package',
          requestedById: tx.initiatedById,
          createdAt: t.clock.now(),
        });
      });
      const xml = serializeAckR3({
        ackBatchNumber: 'CVP-ACK-9',
        senderId: 'HC-CVP-SIM',
        receiverId: 'BIOMED-SYNTH',
        creationTime: '20261204220005+0000',
        ackedBatchNumber: 'BIO-BATCH-SYNTH-9',
        batchCode: code,
        messages: [],
      });
      const r = await t.acks.ingestPayload(t.system(), {
        payload: txt(xml),
        contentType: 'application/xml',
      });
      expect(r.transmission?.status).toBe(code === 'AA' ? 'accepted' : 'rejected');
      const names = t.core.events.published().map((e) => e.name);
      const e2b = t.core.events.published().find((e) => e.name === 'submission.e2b.ack_received');
      expect(e2b?.payload).toMatchObject({
        ackCode: code,
        icsrMessageId: '019acb00-0000-7000-9000-00000000e2b9',
      });
      expect(names.includes('submission.receipt.confirmed')).toBe(code === 'AA');
      if (code === 'AA') {
        expect(r.transmission?.hcOfficialReceiptAt?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
        expect(r.transmission?.deemedReceiptDate).toBe('2026-12-07');
      }
    });
  }

  it('accusé orphelin : conservé, non rapproché ; second rapprochement refusé', async () => {
    const r = await t.acks.ingestPayload(t.system(), {
      payload: txt(
        buildSimulatedAck('HC-ACK-RECEIPT', {
          'Core-ID': 'INCONNU',
          'Receipt-Timestamp': '2026-12-04T15:00:00Z',
        }),
      ),
    });
    expect(r.ack.transmissionId).toBeUndefined();
    const tx = await toGatewayAck();
    await t.acks.match(t.as('regulatory_affairs'), r.ack.id, { transmissionId: tx.id });
    await expect(
      t.acks.match(t.as('regulatory_affairs'), r.ack.id, { transmissionId: tx.id }),
    ).rejects.toMatchObject({
      details: { reason: 'ACKNOWLEDGEMENT_ALREADY_MATCHED' },
    });
  });
});
