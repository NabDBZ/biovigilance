// Module M4 du travailleur (lot M4-24) : registre, ports HTTP vers l'API de M4, boîte de dépôt
// locale (doublure SFTP), file BullMQ `m4-jobs`. Données synthétiques ; aucun envoi réel.
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WORKER_MODULES } from '../src/modules/index.js';
import { m4WorkerJobs, m4WorkerModule } from '../src/modules/m4.js';
import { InlineM4JobRunner } from '../src/m4/jobs.js';
import type { M4InboxFs } from '../src/m4/http-ports.js';

const ENV = { M4_API_BASE_URL: 'http://m4.test', M4_WORKER_TOKEN: 'jeton-synthetique' };
const R = '019acb00-0000-7000-9000-000000000001';
const C = '019acb00-0000-7000-9000-000000000002';
const P = '019acb00-0000-7000-9000-000000000003';
const F = '019acb00-0000-7000-9000-000000000004';

/** Fausse API : enregistre les appels et rend des réponses synthétiques. */
function fakeApi() {
  const calls: { method: string; path: string; body?: unknown; auth?: string }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body =
      typeof init.body === 'string'
        ? JSON.parse(init.body)
        : init.body instanceof FormData
          ? [...init.body.keys()]
          : undefined;
    calls.push({
      method: init.method ?? 'GET',
      path,
      body,
      auth: (init.headers as Record<string, string>).authorization,
    });
    const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
    if (path.endsWith('/jobs/recall-follow-ups') && init.method === 'GET') {
      return json([
        { recallId: R, consigneeId: C, notifiedAt: '2027-03-10T21:00:00Z', followUpCount: 0 },
      ]);
    }
    if (path.endsWith('/jobs/shortage-forecast') && init.method === 'GET') return json([P]);
    if (path.endsWith('/jobs/shortage-forecast')) return json({ signal: true });
    if (path.endsWith('/jobs/rsd-monthly') && init.method === 'GET') return json([F]);
    if (path.endsWith('/imports')) return new Response('{}', { status: 202 });
    return json({ ok: true });
  }) as unknown as typeof fetch;
  return { calls, impl };
}

/** Système de fichiers en mémoire. */
function memFs(files: Record<string, string>): M4InboxFs & { files: Record<string, string> } {
  const dirs = (p: string) =>
    Object.keys(files).some((f) => f.startsWith(`${p.replace(/\/$/, '')}/`));
  return {
    files,
    readdir: async (dir) => [
      ...new Set(
        Object.keys(files)
          .filter((f) => f.startsWith(`${dir}/`))
          .map((f) => f.slice(dir.length + 1).split('/')[0]!),
      ),
    ],
    readFile: async (p) => files[p]!,
    rename: async (a, b) => {
      files[b] = files[a]!;
      Reflect.deleteProperty(files, a);
    },
    mkdir: async () => undefined,
    isDirectory: async (p) => dirs(p),
  };
}

describe('M4 — module du travailleur', () => {
  it('une ligne dans WORKER_MODULES ; non monté sans M4_API_BASE_URL ni M4_WORKER_TOKEN', () => {
    expect(WORKER_MODULES).toContain(m4WorkerModule);
    expect(m4WorkerJobs({})).toBeUndefined();
    expect(m4WorkerJobs({ M4_API_BASE_URL: 'http://m4.test' })).toBeUndefined();
    expect(m4WorkerJobs(ENV)!.map((j) => j.name)).toEqual([
      'recall-follow-ups',
      'shortage-forecast',
      'rsd-monthly',
    ]);
  });

  it('@REQ-M4-009 @REQ-M4-021 @REQ-M4-050 relances, prévision et rapport mensuel par l’API de M4', async () => {
    const api = fakeApi();
    const runner = new InlineM4JobRunner(m4WorkerJobs(ENV, api.impl)!);
    // 3 avril 2027, 12 h HE : brouillon du mois de mars ; relance à 2 j échue.
    await runner.runAll(new Date('2027-04-03T16:00:00Z'));
    expect(runner.reports).toEqual([
      { name: 'recall-follow-ups', report: { followUps: 1 } },
      { name: 'shortage-forecast', report: { presentations: 1, signals: 1 } },
      { name: 'rsd-monthly', report: { counts: 0, drafts: 1 } },
    ]);
    const posts = api.calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.body]);
    expect(posts).toEqual([
      [
        '/api/v1/m4/jobs/recall-follow-ups',
        { recallId: R, consigneeId: C, at: '2027-04-03T16:00:00.000Z' },
      ],
      ['/api/v1/m4/jobs/shortage-forecast', { productPresentationId: P, today: '2027-04-03' }],
      ['/api/v1/m4/jobs/rsd-monthly/draft', { facilityLicenceId: F, period: '2027-03' }],
    ]);
    expect(new Set(api.calls.map((c) => c.auth))).toEqual(new Set(['Bearer jeton-synthetique']));
  });

  it('@REQ-M4-014 relève de la boîte de dépôt : fichier et manifeste déposés en multipart, archivés', async () => {
    const api = fakeApi();
    const name = 'stock_movements_20270331_1.csv';
    const fs = memFs({
      [`/srv/inbound/m4/stock_movements/${name}`]: 'en-tête synthétique',
      [`/srv/inbound/m4/stock_movements/${name}.manifest.json`]: '{}',
      '/srv/inbound/m4/sales/sales_20270331_2.csv': 'sans manifeste',
    });
    const jobs = m4WorkerJobs({ ...ENV, M4_IMPORT_INBOX_DIR: '/srv' }, api.impl, fs)!;
    const pickup = jobs.find((j) => j.name === 'imports-sftp-pickup')!;
    const report = await pickup.processor.run(new Date());
    expect(report).toEqual({ submitted: 1, skipped: 1 });
    expect(api.calls.at(-1)).toMatchObject({
      path: '/api/v1/m4/imports',
      body: ['file', 'manifest'],
    });
    expect(Object.keys(fs.files).filter((f) => f.includes('/archive/'))).toHaveLength(2);
  });

  it.skipIf(!process.env.REDIS_URL)('démarre et arrête la file m4-jobs (BullMQ)', async () => {
    const runtime = m4WorkerModule({
      prisma: {} as never,
      bus: {} as never,
      audit: {} as never,
      connection: { url: process.env.REDIS_URL! },
      queuePrefix: `biovigil-test-${randomBytes(4).toString('hex')}`,
      env: ENV,
    });
    expect(runtime?.name).toBe('m4');
    await runtime!.start();
    await runtime!.close();
  });
});
