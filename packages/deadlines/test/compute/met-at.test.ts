/**
 * Instant de respect (`markMet`, INT-03 ; lot M0-59c) : `metAt` = instant de la preuve, ni futur
 * ni antérieur au jour 0 ; retard calculé sur `metAt`.
 */
import { describe, expect, it } from 'vitest';
import { isBiovigilError } from '@biovigil/contracts';
import {
  MET_AT_FUTURE_TOLERANCE_MS,
  earliestMetAt,
  lateMinutes,
  resolveMetAt,
} from '../../src/index.js';

const NOW = new Date('2027-06-28T14:00:00Z');
const target = { id: 'd-1', day0: '2027-06-09', dueAt: '2027-06-25T03:59:59Z' };

function keyOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (isBiovigilError(e)) return `${e.code}:${e.i18nKey}`;
    throw e;
  }
  return 'ok';
}

describe('REQ-M0-064 INT-03 : instant de respect d’une échéance', () => {
  it('défaut : instant de l’appel ; metAt fourni : instant de la preuve', () => {
    expect(resolveMetAt(target, undefined, NOW).toISOString()).toBe(NOW.toISOString());
    expect(resolveMetAt(target, '2027-06-24T15:00:00Z', NOW).toISOString()).toBe(
      '2027-06-24T15:00:00.000Z',
    );
  });

  it('metAt futur refusé (au-delà de la tolérance d’horloge)', () => {
    const justAhead = new Date(NOW.getTime() + MET_AT_FUTURE_TOLERANCE_MS).toISOString();
    expect(keyOf(() => resolveMetAt(target, justAhead, NOW))).toBe('ok');
    expect(keyOf(() => resolveMetAt(target, '2027-06-28T14:01:01Z', NOW))).toBe(
      'VALIDATION:errors.deadlines.met_at_future',
    );
  });

  it('metAt antérieur au jour 0 (00:00 HE, ou day0At) refusé ; égal admis', () => {
    expect(earliestMetAt(target)).toBe(Date.parse('2027-06-09T04:00:00Z'));
    expect(keyOf(() => resolveMetAt(target, '2027-06-09T03:59:59Z', NOW))).toBe(
      'VALIDATION:errors.deadlines.met_at_before_day0',
    );
    expect(keyOf(() => resolveMetAt(target, '2027-06-09T04:00:00Z', NOW))).toBe('ok');
    const hours = { ...target, day0At: '2027-06-09T18:30:00Z' };
    expect(keyOf(() => resolveMetAt(hours, '2027-06-09T18:29:00Z', NOW))).toBe(
      'VALIDATION:errors.deadlines.met_at_before_day0',
    );
    // Hiver (HNE, UTC-5) : 00:00 HE = 05:00Z.
    expect(earliestMetAt({ day0: '2027-01-15' })).toBe(Date.parse('2027-01-15T05:00:00Z'));
  });

  it('offset_before : le « jour 0 » est la date cible, la preuve la précède', () => {
    const before = { ...target, day0: '2027-09-01', computationKind: 'offset_before' as const };
    expect(keyOf(() => resolveMetAt(before, '2027-06-20T12:00:00Z', NOW))).toBe('ok');
  });

  it('metAt invalide refusé ; retard en minutes entamées', () => {
    expect(keyOf(() => resolveMetAt(target, 'pas-une-date', NOW))).toBe(
      'VALIDATION:errors.deadlines.invalid_evidence',
    );
    const due = new Date('2027-06-25T03:59:59Z');
    expect(lateMinutes(due, new Date('2027-06-25T03:59:59Z'))).toBeNull();
    expect(lateMinutes(due, new Date('2027-06-25T04:00:00Z'))).toBe(1);
    expect(lateMinutes(due, new Date('2027-06-25T05:00:59Z'))).toBe(61);
  });
});
