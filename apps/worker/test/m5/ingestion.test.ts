// M5-04, M5-07 : file `m5-ingestion`, commandes vers l'API (`m5-api`), horloges quotidiennes,
// module du registre du travailleur. Données synthétiques ; aucun appel réseau (QO-57).
// REQ-M5-027 (veille), REQ-M5-003 (horloges de norme).
import { Queue } from 'bullmq';
import { connectionFromUrl } from '@biovigil/events';
import { afterAll, describe, expect, it } from 'vitest';
import {
  InlineM5Clocks,
  M5ClocksRunner,
  M5IngestionRunner,
  MemoryCommandSink,
  MemoryM5SourceRepository,
  MemoryRawStore,
  RECALLS_SYNTH,
  m5QueueName,
  processIngestionJob,
} from './support.js';
import { REDIS_URL, queuePrefix, waitFor } from '../helpers.js';
import { WORKER_MODULES } from '../../src/modules/index.js';
import { m5WorkerModule } from '../../src/modules/m5.js';

function repo(enabled: boolean) {
  const r = new MemoryM5SourceRepository();
  r.sources.set('S09', {
    id: 'src-s09',
    code: 'S09',
    connectorKey: 'recalls',
    enabled,
    pollCron: '0 6 * * *',
    config: {},
  });
  return r;
}

describe('M5-07 exécution d’une source par le travailleur', () => {
  it('source désactivée (défaut) : rien n’est exécuté ni transmis', async () => {
    const sink = new MemoryCommandSink();
    const out = await processIngestionJob(
      { sourceCode: 'S09', trigger: 'schedule' },
      { sources: repo(false), rawStore: new MemoryRawStore(), sink },
    );
    expect(out?.result.status).toBe('skipped_disabled');
    expect(sink.sent).toEqual([]);
  });

  it('source inconnue : ignorée', async () => {
    const sink = new MemoryCommandSink();
    const out = await processIngestionJob(
      { sourceCode: 'S99', trigger: 'manual' },
      { sources: repo(false), rawStore: new MemoryRawStore(), sink },
    );
    expect(out).toBeUndefined();
  });

  it('@REQ-M5-027 exécution manuelle sans réseau : échec transmis à l’API (disjoncteur côté API)', async () => {
    const sink = new MemoryCommandSink();
    await processIngestionJob(
      { sourceCode: 'S09', trigger: 'manual', runId: 'run-1' },
      { sources: repo(false), rawStore: new MemoryRawStore(), sink, sleep: async () => undefined },
    );
    expect(sink.sent).toHaveLength(1);
    const c = sink.sent[0]!;
    expect(c.kind).toBe('apply_run');
    if (c.kind !== 'apply_run') throw new Error('commande attendue');
    expect(c.runId).toBe('run-1');
    expect(c.result.status).toBe('failed');
    expect(c.cursor).toBeUndefined();
  });

  it('@REQ-M5-027 téléversement (mode dégradé) : statut « manual », utilisateur et curseur', async () => {
    const sink = new MemoryCommandSink();
    const sources = repo(false);
    sources.states.set('src-s09', { OLD: { nid: 'OLD' } });
    await processIngestionJob(
      {
        sourceCode: 'S09',
        trigger: 'upload',
        upload: {
          base64: Buffer.from(RECALLS_SYNTH).toString('base64'),
          filename: 'SCRSAMDonneesOuvertes.json',
          actorUserId: '00000000-0000-7000-8000-0000000000aa',
        },
      },
      { sources, rawStore: new MemoryRawStore(), sink },
    );
    const c = sink.sent[0]!;
    if (c.kind !== 'apply_run') throw new Error('commande attendue');
    expect(c.result.status).toBe('manual');
    expect(c.actorUserId).toBe('00000000-0000-7000-8000-0000000000aa');
    // Connecteur non « liste complète » : l'état précédent est conservé.
    expect(Object.keys(c.cursor?.state ?? {}).sort()).toEqual(['OLD', 'SYN-1']);
    expect('state' in c.result).toBe(false);
  });
});

describe('M5-04 horloges de norme (passe quotidienne)', () => {
  it('@REQ-M5-003 une seule passe par jour (heure de l’Est)', async () => {
    const sink = new MemoryCommandSink();
    let now = new Date('2027-03-01T08:15:00Z');
    const clocks = new InlineM5Clocks(sink, { now: () => now });
    expect(await clocks.tick()).toBe(true);
    expect(await clocks.tick()).toBe(false);
    now = new Date('2027-03-02T08:15:00Z');
    expect(await clocks.tick()).toBe(true);
    expect(sink.sent.map((c) => c.kind)).toEqual(['evaluate_clocks', 'evaluate_clocks']);
  });
});

describe('Registre du travailleur', () => {
  it('M5 y figure ; désactivé sous NODE_ENV=test sauf M5_WORKER=on', () => {
    expect(WORKER_MODULES).toContain(m5WorkerModule);
    const base = {
      prisma: {} as never,
      bus: {} as never,
      audit: {} as never,
      connection: {},
      queuePrefix: 'x',
    };
    expect(m5WorkerModule({ ...base, env: { NODE_ENV: 'test' } })).toBeUndefined();
    expect(m5WorkerModule({ ...base, env: { M5_WORKER: 'off' } })).toBeUndefined();
  });
});

describe.skipIf(!REDIS_URL)('Files BullMQ de M5 (Redis local)', () => {
  const prefix = queuePrefix('m5');
  const connection = REDIS_URL ? connectionFromUrl(REDIS_URL) : {};
  afterAll(async () => {
    for (const name of ['m5-ingestion', 'm5-clocks', 'm5-api']) {
      const q = new Queue(m5QueueName(prefix, name), { connection });
      await q.obliterate({ force: true });
      await q.close();
    }
  });

  it('@REQ-M5-027 tâche répétée pour une source active seulement ; exécution manuelle en file', async () => {
    const sink = new MemoryCommandSink();
    const sources = repo(true);
    const runner = new M5IngestionRunner({
      sources,
      rawStore: new MemoryRawStore(),
      sink,
      connection,
      queuePrefix: prefix,
      sleep: async () => undefined,
    });
    await runner.start();
    try {
      expect(await runner.syncSchedules()).toEqual(['m5-source-S09']);
      sources.sources.get('S09')!.enabled = false;
      expect(await runner.syncSchedules()).toEqual([]);
      await runner.enqueue({ sourceCode: 'S09', trigger: 'manual', runId: 'run-q' });
      await waitFor(() => sink.sent.length > 0);
      expect(sink.sent[0]).toMatchObject({ kind: 'apply_run', runId: 'run-q' });
    } finally {
      await runner.close();
    }
  });

  it('@REQ-M5-003 passe des horloges : commande « evaluate_clocks »', async () => {
    const sink = new MemoryCommandSink();
    const clocks = new M5ClocksRunner({ sink, connection, queuePrefix: prefix });
    await clocks.start();
    try {
      await clocks.runNow();
      await waitFor(() => sink.sent.length > 0);
      expect(sink.sent[0]?.kind).toBe('evaluate_clocks');
    } finally {
      await clocks.close();
    }
  });
});
