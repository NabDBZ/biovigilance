import { describe, expect, it } from 'vitest';
import { runIq, toMarkdown, type IqExpected, type IqFacts } from '../src/index.js';

const expected: IqExpected = {
  version: '1.4.0',
  commitSha: 'c'.repeat(40),
  imageDigests: { api: `sha256:${'d'.repeat(64)}`, web: `sha256:${'e'.repeat(64)}` },
  migrations: ['0001_core', '20261129200000_m7_01_validation'],
  configHash: 'f'.repeat(64),
  allowedRegions: ['canadaeast'],
  maxClockSkewMs: 1000,
  maxRestoreAgeDays: 90,
};

const facts = (): IqFacts => ({
  collectedAt: '2026-12-07T15:00:00Z',
  systemInfo: {
    application: { version: '1.4.0', commitSha: 'c'.repeat(40) },
    migrations: ['0001_core', '20261129200000_m7_01_validation'],
    configHash: 'f'.repeat(64),
    dataRegion: 'canadaeast',
    lastRestoreTestAt: '2026-11-15T12:00:00Z',
  },
  deployedImages: { api: `sha256:${'d'.repeat(64)}`, web: `sha256:${'e'.repeat(64)}` },
  serviceRegions: { database: 'canadaeast', objects: 'canadaeast', logs: 'canadaeast' },
  encryption: { databaseAtRest: true, objectStoreAtRest: true, tlsMinVersion: '1.2' },
  backups: { enabled: true, lastBackupAt: '2026-12-07T03:00:00Z' },
  ntpOffsetMs: 12,
});

describe('REQ-M7-001 REQ-M7-010 REQ-M7-012 REQ-M7-021 IQ automatisée (M7-11)', () => {
  it('conforme quand chaque fait correspond à la version candidate', () => {
    const r = runIq(expected, facts());
    expect(r.passed).toBe(true);
    expect(r.checks.map((c) => c.code)).toEqual([
      'IQ-01',
      'IQ-02',
      'IQ-03:api',
      'IQ-03:web',
      'IQ-04',
      'IQ-05',
      'IQ-06',
      'IQ-07',
      'IQ-08',
      'IQ-09',
      'IQ-10',
    ]);
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(toMarkdown(r)).toContain('**conforme**');
  });

  it('non conforme : image modifiée, migration manquante, région hors Québec, restauration ancienne, horloge', () => {
    const f = facts();
    f.deployedImages.web = `sha256:${'0'.repeat(64)}`;
    f.systemInfo.migrations = ['0001_core', 'x_inattendue'];
    f.serviceRegions.logs = 'canadacentral';
    f.backups.geoRedundantRegion = 'canadacentral';
    f.systemInfo.lastRestoreTestAt = '2026-08-01T00:00:00Z';
    f.encryption.tlsMinVersion = '1.0';
    f.backups.lastBackupAt = '2026-12-05T00:00:00Z';
    f.ntpOffsetMs = -5000;
    const r = runIq(expected, f);
    expect(r.passed).toBe(false);
    expect(r.checks.filter((c) => !c.ok).map((c) => c.code)).toEqual([
      'IQ-03:web',
      'IQ-04',
      'IQ-06',
      'IQ-06b',
      'IQ-07',
      'IQ-08',
      'IQ-09',
      'IQ-10',
    ]);
    expect(r.checks.find((c) => c.code === 'IQ-04')?.actual).toContain('x_inattendue');
    expect(toMarkdown(r)).toContain('**écart**');
  });
});
