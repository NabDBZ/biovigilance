import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { EVENT_REGISTRY, inspectEventPayloadSchema, parseEventEnvelope } from '../../src/index.js';
import {
  SUPPLY_EVENTS,
  supplyComplaintAdverseEventDetected,
  supplyDestructionRecorded,
  supplyRecallDecided,
  supplyRsdMonthlyReportSubmitted,
  supplyShortagePosted,
} from '../../src/m4/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const ID2 = '01890a5d-ac96-774b-bcce-b302099a8058';
const AT = '2027-01-15T14:05:00Z';

const envelope = (name: string, payload: unknown) => ({
  id: ID,
  name,
  schemaVersion: 1,
  occurredAt: AT,
  correlationId: 'corr-1',
  payload,
});

describe('événements supply.* (M4 §8, 04 §3.3)', () => {
  it('couvre exactement les 40 événements M4 du registre, émetteur m4, version 1', () => {
    const declared = SUPPLY_EVENTS.map((e) => e.name).sort();
    const registered = EVENT_REGISTRY.filter((e) => e.emitter === 'm4')
      .map((e) => e.name)
      .sort();
    expect(declared).toEqual(registered);
    expect(new Set(declared).size).toBe(40);
    for (const e of SUPPLY_EVENTS) {
      expect(e.owner).toBe('m4');
      expect(e.schemaVersion).toBe(1);
      expect(e.name.startsWith('supply.')).toBe(true);
    }
  });

  it('charges utiles strictes, sans champ PII ni type ouvert', () => {
    for (const e of SUPPLY_EVENTS) {
      expect(inspectEventPayloadSchema(e.payload as z.ZodTypeAny), e.name).toEqual([]);
    }
  });

  it('accepte une enveloppe valide de supply.recall.decided', () => {
    const env = parseEventEnvelope(
      supplyRecallDecided,
      envelope('supply.recall.decided', {
        recallId: ID,
        number: 'BIO-RAP-2027-0001',
        recallClass: 'I',
        decisionAt: AT,
        lotIds: [ID2],
        productPresentationIds: [ID2],
        causesShortage: false,
      }),
    );
    expect(env.payload.recallClass).toBe('I');
  });

  it('refuse un champ hors schéma (PII) et une classe inconnue', () => {
    const base = {
      complaintId: ID,
      number: 'BIO-PQ-2027-000001',
      receivedAt: AT,
      productPresentationId: ID2,
    };
    expect(
      supplyComplaintAdverseEventDetected.payload.safeParse({ ...base, reporterName: 'X' }).success,
    ).toBe(false);
    expect(supplyComplaintAdverseEventDetected.payload.safeParse(base).success).toBe(true);
    expect(
      supplyRecallDecided.payload.safeParse({
        recallId: ID,
        number: 'BIO-RAP-2027-0001',
        recallClass: 'IV',
        decisionAt: AT,
        lotIds: [],
        productPresentationIds: [ID2],
        causesShortage: true,
      }).success,
    ).toBe(false);
  });

  it('refuse une enveloppe au mauvais nom ou à la mauvaise version', () => {
    const payload = { reportId: ID, period: '2027-01', version: 1, isNil: true, isFinal: false };
    expect(() =>
      parseEventEnvelope(
        supplyRsdMonthlyReportSubmitted,
        envelope('supply.rsd_monthly_report.generated', payload),
      ),
    ).toThrow();
    expect(() =>
      parseEventEnvelope(supplyRsdMonthlyReportSubmitted, {
        ...envelope('supply.rsd_monthly_report.submitted', payload),
        schemaVersion: 2,
      }),
    ).toThrow();
    expect(
      supplyRsdMonthlyReportSubmitted.payload.safeParse({ ...payload, period: '2027-13' }).success,
    ).toBe(false);
  });

  it('valide les charges utiles de pénurie et de destruction', () => {
    expect(
      supplyShortagePosted.payload.safeParse({
        shortageId: ID,
        productPresentationId: ID2,
        rule: 'unanticipated',
        status: 'posted_actual',
        at: AT,
      }).success,
    ).toBe(true);
    expect(
      supplyDestructionRecorded.payload.safeParse({ destructionId: ID, lines: [] }).success,
    ).toBe(false);
    expect(
      supplyDestructionRecorded.payload.safeParse({
        destructionId: ID,
        lines: [{ lotId: ID2, qtyUnits: 0 }],
      }).success,
    ).toBe(false);
  });
});
