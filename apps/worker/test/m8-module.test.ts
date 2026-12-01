// M8 : branchement dans le travailleur (registre `WORKER_MODULES`) et commande du rapport mensuel.
// REQ-M8-009
import { randomBytes } from 'node:crypto';
import type { AuditService, EventBus } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { ExecReportClient, previousMonthOf } from '../src/m8/exec-report/exec-report.js';
import { WORKER_MODULES } from '../src/modules/index.js';
import { m8WorkerModule } from '../src/modules/m8.js';

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

function ctx(env: Record<string, string | undefined>) {
  const url = new URL(REDIS_URL);
  return {
    prisma: {} as PrismaClient,
    bus: {} as EventBus,
    audit: {} as AuditService,
    connection: { host: url.hostname, port: Number(url.port || 6379) },
    queuePrefix: `m8-mod-test-${randomBytes(4).toString('hex')}`,
    env,
  };
}

describe('M8 dans le travailleur', () => {
  it('une ligne du registre ; non démarré sans configuration', () => {
    expect(WORKER_MODULES).toContain(m8WorkerModule);
    expect(m8WorkerModule(ctx({}))).toBeUndefined();
    expect(m8WorkerModule(ctx({ M8_INTERNAL_API_URL: 'http://api' }))).toBeUndefined();
  });

  it('démarre et s’arrête proprement avec la configuration (files répétées sur Redis local)', async () => {
    const rt = m8WorkerModule(
      ctx({ M8_INTERNAL_API_URL: 'http://127.0.0.1:1', M8_WORKER_SERVICE_TOKEN: 'svc-token' }),
    );
    expect(rt?.name).toBe('m8');
    await rt?.start();
    await rt?.close();
  });
});

describe('REQ-M8-009 commande du rapport du mois précédent', () => {
  it('mois précédent en heure de l’Est (le 1er à 01 h HE = 06 h UTC ; passage d’année)', () => {
    expect(previousMonthOf(new Date('2027-02-01T11:00:00Z'))).toBe('2027-01');
    expect(previousMonthOf(new Date('2027-01-01T11:00:00Z'))).toBe('2026-12');
    // 31 janvier 23 h HE = 1er février 04 h UTC : encore janvier en heure de l'Est.
    expect(previousMonthOf(new Date('2027-02-01T04:00:00Z'))).toBe('2026-12');
  });

  it('appelle l’API avec le jeton de service ; 409 = déjà généré ; autre erreur = échec', async () => {
    const calls: { url: string; auth: string; method: string }[] = [];
    const mk = (status: number) =>
      new ExecReportClient({
        baseUrl: 'http://api.test',
        token: 'svc-token',
        fetch: (async (url: string, init: RequestInit) => {
          calls.push({
            url,
            auth: (init.headers as Record<string, string>)['authorization'] ?? '',
            method: init.method ?? '',
          });
          return { ok: status < 400, status };
        }) as unknown as typeof fetch,
      });
    expect(await mk(200).generate('2027-01')).toEqual({ month: '2027-01', status: 'generated' });
    expect(calls[0]).toEqual({
      url: 'http://api.test/api/v1/m8/exec-reports/2027-01/generate',
      auth: 'Bearer svc-token',
      method: 'POST',
    });
    expect(await mk(409).generate('2027-01')).toEqual({ month: '2027-01', status: 'exists' });
    await expect(mk(500).generate('2027-01')).rejects.toMatchObject({ status: 500 });
  });
});
