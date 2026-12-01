/** M0-52 — lisibilité des archives (REQ-M0-046). Données synthétiques. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  runArchiveReadabilityCheck,
  selectSample,
  type ArchiveSample,
} from '../src/m0-core/archive-readability/index.js';

const NOW = new Date('2027-12-01T12:00:00Z');
const bytes = (s: string) => new TextEncoder().encode(s);
const sample = (id: string, signedAt: string, content = id, sha = content): ArchiveSample => ({
  id,
  signedAt: new Date(signedAt),
  sha256: createHash('sha256').update(bytes(sha)).digest('hex'),
  read: async () => bytes(content),
});

describe('M0-52 — lisibilité des archives', () => {
  it('@REQ-M0-046 échantillon de PDF/A de plus de 12 mois : rouvert, revalidé, comparé au hachage', async () => {
    const all = [
      sample('a1', '2026-01-10T00:00:00Z'),
      sample('a2', '2026-06-01T00:00:00Z'),
      sample('recent', '2027-10-01T00:00:00Z'), // moins de 12 mois : exclu
    ];
    expect(selectSample(all, NOW, 10).map((a) => a.id)).toEqual(['a1', 'a2']);
    const ok = await runArchiveReadabilityCheck(all, {
      now: NOW,
      validatePdfA: async () => ({ ok: true, problems: [] }),
    });
    expect(ok).toMatchObject({ rule: 'CORE_ARCHIVE_READABILITY_CHECK', sampled: 2, passed: true });
  });

  it('@REQ-M0-046 hachage divergent, lecture impossible ou PDF/A invalide : échec signalé', async () => {
    const bad = [
      sample('h', '2026-01-01T00:00:00Z', 'contenu', 'autre'),
      { ...sample('r', '2026-01-02T00:00:00Z'), read: async () => Promise.reject(new Error('io')) },
      sample('p', '2026-01-03T00:00:00Z'),
    ];
    const report = await runArchiveReadabilityCheck(bad, {
      now: NOW,
      validatePdfA: async (b) =>
        new TextDecoder().decode(b) === 'p'
          ? { ok: false, problems: ['fonts_not_embedded'] }
          : { ok: true, problems: [] },
    });
    expect(report.passed).toBe(false);
    const by = Object.fromEntries(report.results.map((r) => [r.id, r.problems]));
    expect(by.h).toContain('hash_mismatch');
    expect(by.r).toContain('unreadable');
    expect(by.p).toContain('fonts_not_embedded');
  });
});
