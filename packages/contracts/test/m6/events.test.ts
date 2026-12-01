/**
 * Événements `submission.*` : enveloppes valides et invalides, absence de PII (04 §3.2 règle 6),
 * `hcOfficialReceiptAt` obligatoire sur `submission.receipt.confirmed` (INT-03).
 */
import { describe, expect, it } from 'vitest';
import { inspectEventPayloadSchema, parseEventEnvelope } from '../../src/index.js';
import {
  SUBMISSION_EVENTS,
  submissionE2bAckReceived,
  submissionReceiptConfirmed,
  submissionRequestReceived,
  submissionTransmissionFailed,
} from '../../src/m6/index.js';

const ID = (n: number) => `01890a5d-ac96-774b-bcce-b3020990${String(n).padStart(4, '0')}`;
const NOW = '2027-03-01T21:59:00.000Z';

function envelope(name: string, payload: unknown) {
  return {
    id: ID(1),
    name,
    schemaVersion: 1,
    occurredAt: NOW,
    actor: { kind: 'service', id: ID(2) },
    correlationId: 'corr-1',
    payload,
  };
}

const receipt = {
  submissionId: ID(10),
  transmissionId: ID(11),
  sourceModule: 'm4',
  sourceRef: 'recall:BIO-RCL-2027-000012:frm0356',
  deadlineId: ID(12),
  hcOfficialReceiptAt: NOW,
  deemedReceiptDate: '2027-03-02',
  channel: 'email',
};

describe('événements submission.*', () => {
  it('aucun schéma ne contient de PII, d’objet non strict ou de type ouvert', () => {
    for (const e of SUBMISSION_EVENTS)
      expect(inspectEventPayloadSchema(e.payload), e.name).toEqual([]);
  });

  it('submission.receipt.confirmed : valide avec hcOfficialReceiptAt (INT-03)', () => {
    const env = parseEventEnvelope(
      submissionReceiptConfirmed,
      envelope('submission.receipt.confirmed', receipt),
    );
    expect(env.payload.hcOfficialReceiptAt).toBe(NOW);
  });

  it('submission.receipt.confirmed : refusé sans hcOfficialReceiptAt ou avec un champ en trop', () => {
    const { hcOfficialReceiptAt: _omit, ...withoutReceipt } = receipt;
    expect(() =>
      parseEventEnvelope(
        submissionReceiptConfirmed,
        envelope('submission.receipt.confirmed', withoutReceipt),
      ),
    ).toThrow();
    expect(() =>
      parseEventEnvelope(
        submissionReceiptConfirmed,
        envelope('submission.receipt.confirmed', { ...receipt, patientInitials: 'AB' }),
      ),
    ).toThrow();
    expect(() =>
      parseEventEnvelope(
        submissionReceiptConfirmed,
        envelope('submission.receipt.confirmed', { ...receipt, hcOfficialReceiptAt: '2027-03-01' }),
      ),
    ).toThrow();
  });

  it('refuse une enveloppe au nom ou à la version inattendus', () => {
    const payload = {
      submissionId: ID(10),
      authority: 'HC_MHPD',
      sourceModule: 'm2',
      sourceRef: 'asr:1',
    };
    expect(() =>
      parseEventEnvelope(submissionRequestReceived, envelope('submission.package.signed', payload)),
    ).toThrow();
    expect(() =>
      parseEventEnvelope(submissionRequestReceived, {
        ...envelope('submission.request.received', payload),
        schemaVersion: 2,
      }),
    ).toThrow();
    expect(
      parseEventEnvelope(
        submissionRequestReceived,
        envelope('submission.request.received', payload),
      ).payload.sourceModule,
    ).toBe('m2');
  });

  it('submission.e2b.ack_received : code ACK énuméré, sans contenu E2B', () => {
    const ok = {
      submissionId: ID(10),
      icsrMessageId: ID(20),
      ackCode: 'AR',
      ackFileId: ID(21),
    };
    expect(submissionE2bAckReceived.payload.safeParse(ok).success).toBe(true);
    expect(submissionE2bAckReceived.payload.safeParse({ ...ok, ackCode: 'XX' }).success).toBe(
      false,
    );
    expect(
      submissionE2bAckReceived.payload.safeParse({ ...ok, narrative: 'texte libre' }).success,
    ).toBe(false);
  });

  it('submission.transmission.failed : errorCode technique seulement', () => {
    const ok = {
      transmissionId: ID(30),
      submissionId: ID(10),
      channel: 'CESG_AS2',
      mode: 'direct',
      environment: 'test',
      attempt: 3,
      errorCode: 'AS2_TIMEOUT',
    };
    expect(submissionTransmissionFailed.payload.safeParse(ok).success).toBe(true);
    expect(
      submissionTransmissionFailed.payload.safeParse({ ...ok, errorCode: 'Échec chez Jean' })
        .success,
    ).toBe(false);
    expect(submissionTransmissionFailed.payload.safeParse({ ...ok, attempt: 0 }).success).toBe(
      false,
    );
  });
});
