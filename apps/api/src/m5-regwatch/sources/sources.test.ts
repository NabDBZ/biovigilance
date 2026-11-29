// M5-04, M5-07 (côté API) : commandes du travailleur (`apply_run`, `evaluate_clocks`), sources
// (exécution manuelle, téléversement, configuration), curseur et observations complémentaires.
// Données synthétiques ; aucun appel réseau.
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';
import { handleM5Command, m5QueueName, QueueIngestionDispatcher } from './api-queue.js';
import type { IngestionRunInput } from './ingestion.service.js';
import { sourceView, runView } from './source.service.js';

const SHA = 'b'.repeat(64);
const run = (over: Partial<IngestionRunInput> = {}): IngestionRunInput => ({
  status: 'success',
  connectorKey: 'gsur',
  trigger: 'schedule',
  rawObjects: [{ objectKey: 'm5/raw/S05/gsur.xlsx', sha256: SHA }],
  changes: [],
  itemsFetched: 0,
  itemsNew: 0,
  itemsChanged: 0,
  ...over,
});

describe('M5-07 commandes du travailleur', () => {
  it('@REQ-M5-027 apply_run : identifiant réservé et curseur conservés', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    const sys = () => t.as('admin_system');
    await handleM5Command(t, sys, {
      kind: 'apply_run',
      sourceCode: 'S05',
      runId: '019acb00-0000-7000-9000-000000000501',
      result: run(),
      cursor: { state: { k1: { rowHash: 'k1' } } },
    });
    const runs = await t.store.ingestionRuns.list();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.id).toBe('019acb00-0000-7000-9000-000000000501');
    expect(runs[0]?.cursor).toEqual({ state: { k1: { rowHash: 'k1' } } });
  });

  it('@REQ-M5-027 téléversement : attribué à l’utilisateur, sans nouvelle vérification', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    await handleM5Command(t, () => t.as('admin_system'), {
      kind: 'apply_run',
      sourceCode: 'S09',
      actorUserId: ra.actor.id,
      result: run({ status: 'manual', trigger: 'upload', connectorKey: 'recalls' }),
    });
    const detail = (await t.store.searchDetails.list())[0];
    expect(detail?.performedBy).toBe('user');
    const r = (await t.store.ingestionRuns.list())[0];
    expect(r?.status).toBe('manual');
  });

  it('@REQ-M5-003 evaluate_clocks : passe des horloges de norme', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    let called = 0;
    await handleM5Command(
      {
        ingestion: t.ingestion,
        authorizations: {
          evaluateClocks: async () => {
            called += 1;
            return { exceeded: [] };
          },
        } as never,
      },
      () => t.as('admin_system'),
      { kind: 'evaluate_clocks', asOf: '2027-02-01T08:15:00Z' },
    );
    expect(called).toBe(1);
  });

  it('file : nom selon le préfixe ; pilote injecté', async () => {
    expect(m5QueueName('biovigil', 'm5-api')).toBe('m5-api');
    expect(m5QueueName('t1', 'm5-api')).toBe('t1-m5-api');
    const added: unknown[] = [];
    const d = new QueueIngestionDispatcher({
      driver: {
        queue: () => ({ add: async (_n, data) => added.push(data), close: async () => undefined }),
        worker: () => ({ close: async () => undefined }),
      },
    });
    await d.dispatch({ sourceCode: 'S01', trigger: 'manual', runId: 'r' });
    expect(added).toHaveLength(1);
  });
});

describe('M5-07 sources (API)', () => {
  it('@REQ-M5-027 exécution manuelle : mise en file, audit ; configuration par l’administration', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    await t.ingestion.applyRun(t.as('admin_system'), 'S05', run());
    const sources = await t.sources.list(t.as('read_only_auditor'));
    expect(sources.map(sourceView)[0]).toMatchObject({ code: 'S05', enabled: false });
    const { runId } = await t.sources.run(t.as('regulatory_affairs'), 'S05', {
      trigger: 'manual',
    });
    expect(t.dispatcher.jobs).toEqual([{ sourceCode: 'S05', trigger: 'manual', runId }]);
    await expect(
      t.sources.patch(t.as('regulatory_affairs'), 'S05', { enabled: true }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const s = await t.sources.patch(t.as('admin_system'), 'S05', {
      enabled: true,
      pollCron: '0 3 * * *',
    });
    expect(s.enabled).toBe(true);
    const runs = await t.sources.runs(t.as('regulatory_affairs'), 'S05');
    expect(runs.map(runView)[0]?.rawSha256).toEqual([SHA]);
    await expect(t.sources.runs(t.as('regulatory_affairs'), 'S77')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('@REQ-M5-027 téléversement : fichier lu dans le stockage de M0, transmis au travailleur', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.ingestion.applyRun(t.as('admin_system'), 'S09', run({ connectorKey: 'recalls' }));
    const file = await t.platform.storage.put(ra, {
      bytes: new TextEncoder().encode('[]'),
      mime: 'application/json',
      filename: 'SCRSAMDonneesOuvertes.json',
    });
    const { runId } = await t.sources.upload(ra, 'S09', {
      fileId: file.fileId,
      retrievedAt: '2027-02-01T14:00:00.000Z',
    });
    const job = t.dispatcher.jobs[0]!;
    expect(job).toMatchObject({ trigger: 'upload', runId, sourceCode: 'S09' });
    expect(Buffer.from(job.upload!.base64, 'base64').toString()).toBe('[]');
    expect(job.upload?.actorUserId).toBe(ra.actor.id);
  });
});
