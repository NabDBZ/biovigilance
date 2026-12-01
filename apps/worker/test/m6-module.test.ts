import { describe, expect, it } from 'vitest';
import { M6JobsClient, m6WorkerModule } from '../src/modules/m6.js';
import { WORKER_MODULES } from '../src/modules/index.js';

describe('module M6 du travailleur (INT-FINAL)', () => {
  it('non démarré sans URL interne ni jeton du compte de service', () => {
    expect(m6WorkerModule({ env: {} } as never)).toBeUndefined();
    expect(WORKER_MODULES).toContain(m6WorkerModule);
  });

  it('appelle POST /api/v1/m6/jobs/:job/run avec le jeton du compte de service', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = new M6JobsClient({
      baseUrl: 'http://api.test/',
      token: 'dev-stub.svc',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ job: 'rep_watch_manual', result: { taskId: 't1' } }));
      }) as never,
    });
    expect(await client.run('rep_watch_manual', { reason: 'fetch_disabled' })).toEqual({
      taskId: 't1',
    });
    expect(calls[0]?.url).toBe('http://api.test/api/v1/m6/jobs/rep_watch_manual/run');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe(
      'Bearer dev-stub.svc',
    );
    expect(calls[0]?.init.body).toBe('{"reason":"fetch_disabled"}');
  });

  it('échec HTTP signalé sans contenu de réponse', async () => {
    const client = new M6JobsClient({
      baseUrl: 'http://api.test',
      token: 't',
      fetch: (async () => new Response('{}', { status: 403 })) as never,
    });
    await expect(client.run('reconciliation')).rejects.toThrow('m6 reconciliation : HTTP 403');
  });
});
