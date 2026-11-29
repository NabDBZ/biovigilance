import { describe, expect, it } from 'vitest';
import { BiovigilError } from '@biovigil/contracts';
import {
  createStructuredLogger,
  isSensitiveLogKey,
  REDACTED,
  redactForLog,
  scrubText,
} from '../src/log.js';
import { CANARY } from './helpers.js';

function capture(level?: 'debug' | 'info' | 'warn' | 'error') {
  const lines: string[] = [];
  const logger = createStructuredLogger({
    sink: (l) => lines.push(l),
    now: () => new Date('2026-11-28T12:00:00.000Z'),
    ...(level ? { level } : {}),
  });
  return { lines, logger };
}

describe('Journal structuré sans PII', () => {
  it('REQ-M0-060 : canari PII — aucune valeur sensible dans les journaux', () => {
    const { lines, logger } = capture('debug');
    const circular: Record<string, unknown> = { id: 'c1' };
    circular.self = circular;
    logger.child({ correlationId: 'corr-1', module: 'm1' }).info('dossier enregistré', {
      caseId: '0190b000-0000-7000-8000-000000000001',
      patient: { initials: CANARY },
      patientName: CANARY,
      date_of_birth: CANARY,
      reporter: { email: CANARY },
      nested: [{ fullName: CANARY, workEmail: CANARY, phone_number: CANARY }],
      contact: `écrire à ${CANARY.toLowerCase()}@exemple.test ou au 514-555-0199`,
      nas: '123 456 789',
      token: CANARY,
      Authorization: `Bearer ${CANARY}`,
      cipher: new Uint8Array(Buffer.from(CANARY)),
      envelope: { $enc: Buffer.from(CANARY).toString('base64'), kid: 'k1' },
      when: new Date('2026-11-28T00:00:00Z'),
      count: 3n,
      circular,
      tags: new Set(['a']),
    });
    logger.error('échec technique', {
      err: new Error(`violation de contrainte : valeur ${CANARY}`),
      biovigil: new BiovigilError('VALIDATION', 'errors.test', { path: 'patient.initials' }),
    });
    logger.warn(`message avec ${CANARY.toLowerCase()}@exemple.test`);
    const out = lines.join('\n');
    expect(lines).toHaveLength(3);
    expect(out).not.toContain(CANARY);
    expect(out).not.toContain(CANARY.toLowerCase());
    expect(out).not.toContain(Buffer.from(CANARY).toString('base64'));
    expect(out).not.toContain('514-555-0199');
    expect(out).not.toContain('123 456 789');
    const first = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(first).toMatchObject({
      level: 'info',
      msg: 'dossier enregistré',
      correlationId: 'corr-1',
      caseId: '0190b000-0000-7000-8000-000000000001',
      patient: REDACTED,
      cipher: '[BINARY]',
      envelope: REDACTED,
      when: '2026-11-28T00:00:00.000Z',
      count: '3',
      tags: ['a'],
    });
    const err = JSON.parse(lines[1]!) as { err: Record<string, unknown>; biovigil: unknown };
    expect(err.err.name).toBe('Error');
    expect(err.err).not.toHaveProperty('message');
    expect(err.biovigil).toMatchObject({
      code: 'VALIDATION',
      i18nKey: 'errors.test',
      details: { path: 'patient.initials' },
    });
  });

  it('niveaux, champs supplémentaires et profondeur', () => {
    const { lines, logger } = capture();
    logger.debug('ignoré');
    expect(lines).toHaveLength(0);
    expect(redactForLog({ code_patient: CANARY }, { extraKeys: ['code-patient'] })).toEqual({
      code_patient: REDACTED,
    });
    let deep: Record<string, unknown> = { v: 1 };
    for (let i = 0; i < 20; i++) deep = { d: deep };
    expect(JSON.stringify(redactForLog(deep, { maxDepth: 3 }))).toContain('[DEPTH]');
    expect(redactForLog({ f: () => 1, s: Symbol('x'), n: null })).toEqual({
      f: undefined,
      s: undefined,
      n: null,
    });
    expect(isSensitiveLogKey('Date-Of-Birth')).toBe(true);
    expect(isSensitiveLogKey('status')).toBe(false);
    expect(scrubText('rien à caviarder 2026-11-28')).toBe('rien à caviarder 2026-11-28');
    expect(scrubText('id 0190b000-0000-7000-8000-000000000001')).toContain('000000000001');
  });
});
