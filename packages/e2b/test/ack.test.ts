import { describe, expect, it } from 'vitest';
import {
  ACK_MAPPING_STATUS,
  parseAck,
  reconcileAck,
  serializeAckR2,
  serializeAckR3,
  type SentMessage,
} from '../src/ack/index.js';
import { AckSchema } from '../src/model/index.js';
import { ACK_FIXTURES } from './support/fixture-cases.js';

const SENT: SentMessage[] = [
  {
    batchNumber: 'SYNTH-BATCH-01',
    messageNumber: 'SYNTH-MSG-01-1',
    safetyReportId: 'CA-BIOMED-2027000001',
  },
];
const ack = (file: string) => AckSchema.parse(ACK_FIXTURES.find((f) => f.file === file)!.ack);

describe('ACK — REQ-M1-039', () => {
  it('la structure des ACK est signalée comme non vérifiée', () => {
    expect(ACK_MAPPING_STATUS).toBe('unverified-pending-ich-package');
  });

  it('REQ-M1-039 @REQ-M1-002 : ACK « AA » avec « CA » rapproché → message accepté', () => {
    const r = reconcileAck(ack('ack-AA-CA'), SENT);
    expect(r.orphanAck).toBe(false);
    expect(r.lines).toEqual([
      expect.objectContaining({ outcome: 'ack_accepted', localReportNumber: 'SYNTH-AER-000001' }),
    ]);
    expect(r.orphanEntries).toEqual([]);
  });

  it('REQ-M1-039 : ACK « AE » avec « CR » → erreur, action requise', () => {
    const r = reconcileAck(ack('ack-AE-CR'), SENT);
    expect(r.lines[0]?.outcome).toBe('ack_error');
    expect(r.lines[0]?.errorText).toContain('E.i.7');
  });

  it('REQ-M1-039 : ACK « AR » → tout le lot est rejeté', () => {
    const r = reconcileAck(ack('ack-AR'), SENT);
    expect(r.lines[0]?.outcome).toBe('ack_rejected');
    expect(r.lines[0]?.errorText).toContain('could not be parsed');
  });

  it('valeur prudente : message absent d’un ACK AE → ack_error ; AA sans détail → accepté', () => {
    const ae = { ...ack('ack-AE-CR'), messages: [] };
    expect(reconcileAck(ae, SENT).lines[0]?.outcome).toBe('ack_error');
    const aa = { ...ack('ack-AA-CA'), messages: [] };
    expect(reconcileAck(aa, SENT).lines[0]?.outcome).toBe('ack_accepted');
  });

  it('§12 point 9 : un ACK orphelin est signalé', () => {
    const orphan = { ...ack('ack-AA-CA'), ackedBatchNumber: 'SYNTH-UNKNOWN' };
    const r = reconcileAck(orphan, SENT);
    expect(r.orphanAck).toBe(true);
    expect(r.lines).toEqual([]);
    expect(r.orphanEntries).toEqual(['SYNTH-MSG-01-1']);
  });

  it('R3 : génération puis analyse', () => {
    const a = ack('ack-AE-CR');
    expect(parseAck(serializeAckR3(a)).ack).toEqual(a);
  });

  it('R2 (ichicsrack) : génération, analyse et rapprochement par C.1.1', () => {
    const a = ack('ack-AA-CA');
    const parsed = parseAck(serializeAckR2(a));
    expect(parsed.issues).toEqual([]);
    expect(parsed.ack?.syntax).toBe('R2');
    expect(parsed.ack?.batchCode).toBe('AA');
    expect(parsed.ack?.messages[0]?.messageNumber).toBe('CA-BIOMED-2027000001');
    expect(reconcileAck(parsed.ack!, SENT).lines[0]?.outcome).toBe('ack_accepted');
    const ar = parseAck(serializeAckR2(ack('ack-AR')));
    expect(ar.ack?.batchCode).toBe('AR');
    const cr = parseAck(serializeAckR2(ack('ack-AE-CR')));
    expect(cr.ack?.messages[0]?.code).toBe('CR');
  });

  it('refuse un document qui n’est pas un ACK, ou un ACK incomplet', () => {
    expect(parseAck('<ichicsr/>').issues[0]?.ruleId).toBe('PARSE-ACK');
    expect(parseAck('<ichicsrack><ichicsrmessageheader/></ichicsrack>').issues[0]?.ruleId).toBe(
      'BV-SCHEMA',
    );
  });
});
