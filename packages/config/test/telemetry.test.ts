// Lot M0-21 : journaux sans PII (test « canari »), corrélation, traces.
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  countRequest,
  createLogger,
  scrubPii,
  withCorrelation,
  withSpan,
} from '../src/telemetry/index.js';

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      lines.push(String(chunk));
      cb();
    },
  });
  return { lines, logger: createLogger({ service: 'test', destination }) };
}

const CANARIES = [
  'CANARI-PII-0001',
  'canari.patient@exemple.test',
  'ABCD 1234 5678',
  '123 456 789',
  '1980-01-01',
  'Camille Canari',
];

describe('journaux', () => {
  it('REQ-M0-060 : canari PII — aucune valeur sensible dans les journaux', () => {
    const { lines, logger } = capture();
    withCorrelation('corr-123', () => {
      logger.info(
        {
          user: { email: 'canari.patient@exemple.test', displayName: 'Camille Canari' },
          payload: {
            narrative: 'texte',
            note: 'né le 1980-01-01, RAMQ ABCD 1234 5678, NAS 123 456 789',
          },
          value: 'CANARI-PII-0001',
          at: '2026-11-29T15:00:00.000Z',
        },
        'Traitement de CANARI-PII-0001 pour canari.patient@exemple.test',
      );
      logger.error({ err: new Error('échec pour canari.patient@exemple.test') }, 'erreur');
    });
    const out = lines.join('');
    for (const c of CANARIES) expect(out).not.toContain(c);
    expect(out).toContain('"correlationId":"corr-123"');
    // Un horodatage ISO n'est pas masqué (seules les dates isolées le sont).
    expect(out).toContain('2026-11-29T15:00:00.000Z');
  });

  it('scrubPii : clés sensibles à toute profondeur', () => {
    expect(scrubPii({ a: { b: { email: 'x@y.test', ok: 1 } } })).toEqual({
      a: { b: { email: '[MASQUÉ]', ok: 1 } },
    });
  });

  it('traces et métriques sans SDK : sans effet, valeur rendue', async () => {
    await expect(withSpan('m0.test', async () => 42, { route: '/x' })).resolves.toBe(42);
    await expect(withSpan('m0.fail', async () => Promise.reject(new Error('x')))).rejects.toThrow(
      'x',
    );
    expect(() => countRequest('/api/v1/health', 200)).not.toThrow();
  });
});
