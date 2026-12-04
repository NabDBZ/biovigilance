// Branchement de M2 dans le travailleur (registre `WORKER_MODULES`) : files répétées sur Redis
// local, processeur = API de M2 (`POST /api/v1/m2/jobs/:job/run`) simulée par un serveur HTTP local.
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuditService, EventBus } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { AiDraftClient, AiDraftProcessError } from '../src/m2/ai-draft-queue.js';
import { M2ApiJobError, M2ApiJobsClient } from '../src/m2/api-jobs.js';
import { WORKER_MODULES } from '../src/modules/index.js';
import { m2WorkerModule } from '../src/modules/m2.js';

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

function ctx(env: Record<string, string | undefined>) {
  const url = new URL(REDIS_URL);
  return {
    prisma: {} as PrismaClient,
    bus: {} as EventBus,
    audit: {} as AuditService,
    connection: { host: url.hostname, port: Number(url.port || 6379) },
    queuePrefix: `m2-mod-test-${randomBytes(4).toString('hex')}`,
    env,
  };
}

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  server = undefined;
});

async function fakeApi(): Promise<{ base: string; calls: { path: string; auth: string }[] }> {
  const calls: { path: string; auth: string }[] = [];
  server = createServer((req, res) => {
    calls.push({ path: req.url ?? '', auth: req.headers.authorization ?? '' });
    const job = /\/jobs\/([a-z_]+)\/run/.exec(req.url ?? '')?.[1];
    res.setHeader('content-type', 'application/json');
    if (job === 'refused') {
      res.statusCode = 403;
      res.end(JSON.stringify({ code: 'FORBIDDEN' }));
      return;
    }
    res.end(
      JSON.stringify({ job, ranAt: new Date().toISOString(), counts: { created: 2, locked: 1 } }),
    );
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, calls };
}

describe('M2 — tâches de fond du travailleur', () => {
  it('est inscrit au registre des modules du travailleur', () => {
    expect(WORKER_MODULES).toContain(m2WorkerModule);
  });

  it('non démarré sans URL de l’API ni jeton de service', () => {
    expect(m2WorkerModule(ctx({}))).toBeUndefined();
    expect(m2WorkerModule(ctx({ M2_INTERNAL_API_URL: 'http://x' }))).toBeUndefined();
  });

  it('client : erreur typée sans corps sensible', async () => {
    const api = await fakeApi();
    const client = new M2ApiJobsClient({ baseUrl: api.base, token: 'synthetic-token' });
    const err = await client.run('refused' as never).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(M2ApiJobError);
    expect((err as M2ApiJobError).status).toBe(403);
    expect((err as M2ApiJobError).code).toBe('FORBIDDEN');
  });

  it('client m2.ai_draft : route de traitement du contrat, erreur typée', async () => {
    const api = await fakeApi();
    const client = new AiDraftClient({ baseUrl: api.base, token: 'synthetic-token' });
    const r = await client.process();
    expect(r.counts).toEqual({ created: 2, locked: 1 });
    expect(api.calls).toEqual([
      { path: '/api/v1/m2/ai-drafts/process', auth: 'Bearer synthetic-token' },
    ]);
    const refused = new AiDraftClient({
      baseUrl: api.base,
      token: 'synthetic-token',
      fetch: async () => new Response(JSON.stringify({ code: 'FORBIDDEN' }), { status: 403 }),
    });
    const err = await refused.process().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiDraftProcessError);
    expect((err as AiDraftProcessError).code).toBe('FORBIDDEN');
  });

  it('M2AsrQueue et files répétées appellent l’API avec le compte de service', async () => {
    const api = await fakeApi();
    const runtime = m2WorkerModule(
      ctx({
        M2_INTERNAL_API_URL: api.base,
        M2_WORKER_SERVICE_TOKEN: 'synthetic-token',
        M2_JOBS_EVERY_MS: '200',
        M2_AI_DRAFT_EVERY_MS: '200',
      }),
    );
    expect(runtime?.name).toBe('m2');
    try {
      await runtime!.start();
      const deadline = Date.now() + 10_000;
      const jobs = () =>
        new Set(
          api.calls.map((c) =>
            c.path === '/api/v1/m2/ai-drafts/process'
              ? 'ai_draft'
              : /\/jobs\/([a-z_]+)\//.exec(c.path)?.[1],
          ),
        );
      while (jobs().size < 5 && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
      expect([...jobs()].sort()).toEqual([
        'ai_draft',
        'asr_tick',
        'commitments_overdue',
        'detection_due',
        'foreign_watch_due',
      ]);
      expect(api.calls.every((c) => c.auth === 'Bearer synthetic-token')).toBe(true);
    } finally {
      await runtime!.close();
    }
  });
});
