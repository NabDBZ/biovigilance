// Analyseur d'accusés (lot M6-14) : heure officielle et jour réputé testés aux limites
// (REQ-M6-008, REQ-M6-009 : 16 h 59 min 59 s / 17 h 00 min 00 s, vendredi, jour férié), MDN,
// accusé FDA, ACK Receipt, rapport de validation, ACK E2B AA/AE/AR, courriel.
import type { IsoDate } from '@biovigil/contracts';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { serializeAckR2, serializeAckR3 } from '@biovigil/e2b';
import { describe, expect, it } from 'vitest';
import { analyzeAckPayload, analyzeMdn } from '../src/acks/analyze.js';
import { deemedReceiptDate, isHcBusinessDay, receiptMetAt } from '../src/acks/receipt.js';
import { buildSimulatedAck } from '../src/acks/simulated.js';

const none = new InMemoryHolidayProvider([]);
const christmas = new InMemoryHolidayProvider([
  { calendar: 'CA_FED', date: '2026-12-25' as IsoDate, approvedBy: 'synth-qa' },
  { calendar: 'ON', date: '2026-12-28' as IsoDate, approvedBy: 'synth-qa' },
]);

describe('jour réputé de réception (REQ-M6-009)', () => {
  it('@REQ-M6-008 @REQ-M6-009 Scénario: L’ACK Receipt fixe la date officielle de réception', () => {
    const at = new Date('2026-12-04T17:00:05-05:00');
    expect(at.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    expect(deemedReceiptDate(at, none)).toBe('2026-12-07');
  });

  it('limites : 16 h 59 min 59 s le jour même, 17 h 00 min 00 s le jour ouvrable suivant', () => {
    expect(deemedReceiptDate(new Date('2026-12-02T16:59:59-05:00'), none)).toBe('2026-12-02');
    expect(deemedReceiptDate(new Date('2026-12-02T17:00:00-05:00'), none)).toBe('2026-12-03');
    // Heure avancée (juillet, UTC-4).
    expect(deemedReceiptDate(new Date('2026-07-08T16:59:59-04:00'), none)).toBe('2026-07-08');
    expect(deemedReceiptDate(new Date('2026-07-08T17:00:00-04:00'), none)).toBe('2026-07-09');
  });

  it('fin de semaine et jours fériés CA_FED + ON (approuvés seulement)', () => {
    expect(deemedReceiptDate(new Date('2026-12-05T10:00:00-05:00'), none)).toBe('2026-12-07');
    expect(deemedReceiptDate(new Date('2026-12-25T10:00:00-05:00'), christmas)).toBe('2026-12-29');
    expect(deemedReceiptDate(new Date('2026-12-24T17:30:00-05:00'), christmas)).toBe('2026-12-29');
    expect(isHcBusinessDay('2026-12-25' as IsoDate, christmas)).toBe(false);
    expect(isHcBusinessDay('2026-12-25' as IsoDate, none)).toBe(true);
  });

  it('INT-03 : metAt = plus tardive de la réception et du début du jour réputé', () => {
    const at = new Date('2026-12-04T22:00:05Z');
    expect(receiptMetAt(at, '2026-12-07' as IsoDate).toISOString()).toBe(
      '2026-12-07T05:00:00.000Z',
    );
    const early = new Date('2026-12-02T15:00:00Z');
    expect(receiptMetAt(early, '2026-12-02' as IsoDate)).toEqual(early);
  });
});

describe('analyse des accusés', () => {
  it('MDN : disposition, signature, MIC', () => {
    const a = analyzeMdn(
      {
        originalMessageId: '<m1>',
        disposition: 'processed',
        processed: true,
        receivedMic: 'AbC=, sha-256',
        signatureValid: true,
      },
      'abc=,sha-256',
    );
    expect(a).toMatchObject({
      type: 'as2_mdn',
      messageId: '<m1>',
      parsed: { micMatches: true, processed: true },
    });
    expect(
      analyzeMdn({
        originalMessageId: '<m1>',
        disposition: 'x',
        processed: false,
        signatureValid: false,
      }).parsed.micMatches,
    ).toBeNull();
  });

  it('@REQ-M6-008 accusé FDA (Core ID), ACK Receipt (heure officielle), rapport (REQ-M6-014)', () => {
    const fda = analyzeAckPayload({
      payload: Buffer.from(
        buildSimulatedAck('FDA-ACK', {
          'Original-Message-ID': '<m1>',
          'Core-ID': 'C-1',
          Center: 'HC',
        }),
      ),
    });
    expect(fda).toMatchObject({
      type: 'fda_ack',
      messageId: '<m1>',
      coreId: 'C-1',
      simulated: true,
    });
    const hc = analyzeAckPayload({
      payload: Buffer.from(
        buildSimulatedAck('HC-ACK-RECEIPT', {
          'Core-ID': 'C-1',
          'Receipt-Timestamp': '2026-12-04T17:00:05-05:00',
        }),
      ),
    });
    expect(hc.type).toBe('hc_ack_receipt');
    expect(hc.officialTimestamp?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    const rep = analyzeAckPayload({
      payload: Buffer.from(
        buildSimulatedAck('HC-VALIDATION-REPORT', {
          'Core-ID': 'C-1',
          Result: 'FAIL',
          Error: 'A07 Sequence Numbering',
        }),
      ),
    });
    expect(rep).toMatchObject({
      type: 'hc_validation_report',
      coreId: 'C-1',
      parsed: { error: 'A07 Sequence Numbering' },
    });
  });

  it('@REQ-M6-022 ACK E2B R3 et R2 : AA, AE, AR, lot acquitté, horodatage', () => {
    for (const [code, ser] of [
      ['AA', serializeAckR3],
      ['AE', serializeAckR3],
      ['AR', serializeAckR2],
    ] as const) {
      const xml = ser({
        ackBatchNumber: 'ACK-1',
        senderId: 'HC-CVP-SIM',
        receiverId: 'BIOMED-SYNTH',
        creationTime: '20261204220005+0000',
        ackedBatchNumber: 'BATCH-1',
        batchCode: code,
        messages: [],
      });
      const a = analyzeAckPayload({ payload: Buffer.from(xml), contentType: 'application/xml' });
      expect(a).toMatchObject({
        type: 'e2b_ack',
        ackCode: code,
        e2bBatchNumber: 'BATCH-1',
        simulated: false,
      });
      expect(a.officialTimestamp?.toISOString()).toBe('2026-12-04T22:00:05.000Z');
    }
  });

  it('courriel (.eml) et contenu inconnu', () => {
    const eml = analyzeAckPayload({
      payload: Buffer.from(
        'Message-ID: <r1@hc>\r\nIn-Reply-To: <s1@biomed>\r\nSubject: Accusé automatique\r\n\r\nMerci',
      ),
    });
    expect(eml).toMatchObject({ type: 'email_auto_reply', messageId: '<s1@biomed>' });
    expect(
      analyzeAckPayload({ payload: Buffer.from([1, 2, 3]), typeHint: 'hc_validation_report' }).type,
    ).toBe('hc_validation_report');
    expect(analyzeAckPayload({ payload: Buffer.from('<pas-un-ack/>') }).type).toBe('other');
  });
});
