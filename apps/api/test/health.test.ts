/**
 * Lot M0-21 : sondes de disponibilité et journal Nest sans PII (test « canari »).
 */
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '@biovigil/config/telemetry';
import { PinoNestLogger, databaseProbe, readiness } from '../src/m0-core/health/index.js';

describe('santé et journaux', () => {
  it('disponibilité : base en panne → down ; sonde lente bornée', async () => {
    const ok = databaseProbe({ $queryRaw: async () => [1] as never });
    const ko = databaseProbe({ $queryRaw: async () => Promise.reject(new Error('ECONNREFUSED')) });
    expect(await readiness({ database: ok })).toEqual({
      status: 'ok',
      checks: { api: 'ok', database: 'ok' },
    });
    expect((await readiness({ database: ko })).status).toBe('down');
    const slow = () => new Promise<'ok'>((r) => setTimeout(() => r('ok'), 500));
    expect((await readiness({ slow }, 50)).checks.slow).toBe('down');
  });

  it('REQ-M0-060 : le journal de l’API ne contient aucune valeur canari', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk, _e, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const log = new PinoNestLogger(createLogger({ service: 'api-test', destination }), [
      'log',
      'error',
      'warn',
    ]);
    log.log('Connexion de canari@exemple.test (CANARI-PII-0001)', 'Auth');
    log.error(new Error('Échec pour ABCD 1234 5678'), undefined, 'Import');
    log.warn({ displayName: 'Camille Canari', count: 2 }, 'Users');
    log.debug('ignoré');
    const out = lines.join('');
    for (const c of [
      'canari@exemple.test',
      'CANARI-PII-0001',
      'ABCD 1234 5678',
      'Camille Canari',
    ]) {
      expect(out).not.toContain(c);
    }
    expect(out).toContain('"context":"Auth"');
    expect(out).not.toContain('ignoré');
  });
});
