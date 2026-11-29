import { describe, expect, it } from 'vitest';
import { InlineM7Jobs } from '../src/m7/jobs.js';
import { m7OfflineKitJob } from '../src/m7/offline-kit/index.js';
import { m7GuidanceWatchJob, normalizePage, pageHash } from '../src/m7/watch/index.js';

describe('REQ-M7-016 REQ-M7-042 veille des lignes directrices (M7-30)', () => {
  it('alerte sur un changement simulé, ignore la date de modification, signale un échec', async () => {
    const pages: Record<string, string> = {
      a: '<p>Annexe 11</p><p>Date de modification : 2026-10-01</p>',
      b: '<p>GUI-0102</p>',
    };
    const hashes = new Map<string, string>();
    const changes: string[] = [];
    const failures: string[] = [];
    const deps = {
      sources: [
        { code: 'A', url: 'a' },
        { code: 'B', url: 'b' },
        { code: 'C', url: 'c' },
      ],
      fetchText: async (url: string) => {
        const p = pages[url];
        if (p === undefined) throw new Error('indisponible');
        return p;
      },
      lastHash: async (c: string) => hashes.get(c),
      saveHash: async (c: string, h: string) => void hashes.set(c, h),
      onChange: async (s: { code: string }) => void changes.push(s.code),
      onFailure: async (s: { code: string }) => void failures.push(s.code),
    };
    const jobs = new InlineM7Jobs([m7GuidanceWatchJob(deps)]);
    expect(await jobs.run()).toEqual([{ checked: 2, changed: 0, failed: 1 }]);
    pages.a = '<p>Annexe 11</p><p>Date de modification : 2026-12-01</p>';
    expect(await jobs.run()).toEqual([{ checked: 2, changed: 0, failed: 1 }]);
    pages.b = '<p>GUI-0102 (révisée)</p>';
    expect(await jobs.run()).toEqual([{ checked: 2, changed: 1, failed: 1 }]);
    expect(changes).toEqual(['B']);
    expect(failures).toEqual(['C', 'C', 'C']);
    expect(normalizePage('<script>x</script><b>a</b>  b')).toBe('a b');
    expect(pageHash('<p>x</p>')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('REQ-M7-020 la trousse hors ligne est exportée chaque jour', async () => {
    const jobs = new InlineM7Jobs([
      m7OfflineKitJob({
        exportKit: async () => ({ version: 'KIT', worklist: { openDeadlines: 4 } }),
      }),
    ]);
    expect(await jobs.run()).toEqual([{ exported: 1, openDeadlines: 4 }]);
  });
});
