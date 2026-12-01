// M6-27 — veille hebdomadaire des versions REP : aucune lecture sans flag, alerte sur un changement
// simulé, tâche manuelle sur échec ou page illisible, une seule lecture le lundi (heure de l'Est).
import { describe, expect, it, vi } from 'vitest';
import {
  parseRepVersions,
  repWatchJob,
  runRepWatch,
  torontoWeekday,
  type M6RepWatchPort,
  type RepPageFetcher,
} from '../src/m6/watch/index.js';

const PAGE = (rt: string) => `<ul><li>CO template - version 2.0</li>
<li>RT template (Regulatory Transaction) version ${rt}</li><li>PI template v1.4</li></ul>`;

/** Port d'essai qui reproduit la comparaison de l'API (dernière version consignée). */
function fakePort() {
  const last = new Map<string, string>();
  const alerts: string[] = [];
  const manual: string[] = [];
  const port: M6RepWatchPort = {
    async observe({ template, version }) {
      const prev = last.get(template);
      last.set(template, version);
      const changed = prev !== undefined && prev !== version;
      if (changed) alerts.push(`${template}:${version}`);
      return { recorded: prev !== version, changed };
    },
    async manualTask(reason) {
      manual.push(reason);
    },
  };
  return { port, alerts, manual };
}

describe('M6-27 — veille des versions REP', () => {
  it('extrait les versions CO, RT et PI', () => {
    const p = parseRepVersions(PAGE('2.1'));
    expect(p.versions).toEqual({ co: '2.0', rt: '2.1', pi: '1.4' });
    expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(parseRepVersions('rien à voir').versions).toEqual({});
  });

  it('@REQ-M6-015 aucune lecture sans flag ni adresse : tâche de vérification manuelle', async () => {
    const { port, manual } = fakePort();
    const fetcher: RepPageFetcher = { fetch: vi.fn() };
    const noFlag = await runRepWatch({
      port,
      fetcher,
      url: 'https://exemple.invalid/rep',
      fetchEnabled: async () => false,
    });
    const noUrl = await runRepWatch({ port, fetcher, fetchEnabled: async () => true });
    expect(noFlag.manual).toBe('fetch_disabled');
    expect(noUrl.manual).toBe('fetch_disabled');
    expect(fetcher.fetch).not.toHaveBeenCalled();
    expect(manual).toEqual(['fetch_disabled', 'fetch_disabled']);
  });

  it('@REQ-M6-015 alerte sur un changement simulé de version', async () => {
    const { port, alerts, manual } = fakePort();
    let rt = '2.1';
    const fetcher: RepPageFetcher = { fetch: async () => ({ status: 200, body: PAGE(rt) }) };
    const opts = {
      port,
      fetcher,
      url: 'https://exemple.invalid/rep',
      fetchEnabled: async () => true,
    };
    expect((await runRepWatch(opts)).changed).toEqual([]); // base
    expect((await runRepWatch(opts)).changed).toEqual([]); // inchangé
    rt = '2.2';
    expect((await runRepWatch(opts)).changed).toEqual(['rt']);
    expect(alerts).toEqual(['rt:2.2']);
    expect(manual).toEqual([]);
  });

  it('échec de lecture ou page illisible : tâche manuelle', async () => {
    const { port, manual } = fakePort();
    const base = { port, url: 'https://exemple.invalid/rep', fetchEnabled: async () => true };
    await runRepWatch({ ...base, fetcher: { fetch: async () => ({ status: 503, body: '' }) } });
    await runRepWatch({ ...base, fetcher: { fetch: async () => Promise.reject(new Error('x')) } });
    await runRepWatch({ ...base, fetcher: { fetch: async () => ({ status: 200, body: 'vide' }) } });
    expect(manual).toEqual(['fetch_failed', 'fetch_failed', 'unparsed']);
  });

  it('une seule lecture le lundi (heure de l’Est)', async () => {
    const { port } = fakePort();
    const fetch = vi.fn(async () => ({ status: 200, body: PAGE('2.1') }));
    let now = new Date('2026-12-07T15:00:00Z'); // lundi
    const job = repWatchJob(
      {
        port,
        fetcher: { fetch },
        url: 'https://exemple.invalid/rep',
        fetchEnabled: async () => true,
      },
      () => now,
    );
    await job.run();
    await job.run();
    expect(fetch).toHaveBeenCalledTimes(1);
    now = new Date('2026-12-08T15:00:00Z'); // mardi
    await job.run();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(torontoWeekday(new Date('2026-12-07T04:00:00Z'))).toBe(0); // dimanche 23 h HE
  });
});
