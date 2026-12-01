import { m0Api } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { computeQaIndicators, type QaIndicatorsDb } from './index.js';

function fakeDb(over: {
  chain?: { at: Date; metadata: unknown } | null;
  restore?: { performedAt: Date; integrityOk: boolean } | null;
  pending?: number;
}): QaIndicatorsDb {
  return {
    auditEvent: { findFirst: async () => over.chain ?? null },
    m7BackupRestoreTest: { findFirst: async () => over.restore ?? null },
    importItem: { count: async () => over.pending ?? 0 },
  };
}

describe('indicateurs de l’AQ', () => {
  it('renvoie null pour les contrôles jamais effectués', async () => {
    const r = await computeQaIndicators(fakeDb({}));
    expect(r).toEqual({
      lastChainVerification: null,
      lastRestoreTest: null,
      pendingImportItems: 0,
    });
  });

  it('renvoie la dernière vérification, le dernier test et le nombre d’items', async () => {
    const r = await computeQaIndicators(
      fakeDb({
        chain: { at: new Date('2026-11-30T07:00:00Z'), metadata: { ok: true } },
        restore: { performedAt: new Date('2026-11-01T12:00:00Z'), integrityOk: false },
        pending: 4,
      }),
    );
    expect(r.lastChainVerification).toEqual({ at: '2026-11-30T07:00:00.000Z', ok: true });
    expect(r.lastRestoreTest).toEqual({ at: '2026-11-01T12:00:00.000Z', ok: false });
    expect(r.pendingImportItems).toBe(4);
    expect(m0Api.qaIndicatorsSchema.safeParse(r).success).toBe(true);
  });

  it('une vérification sans métadonnée ok est un échec (jamais un succès présumé)', async () => {
    const r = await computeQaIndicators(
      fakeDb({ chain: { at: new Date('2026-11-30T07:00:00Z'), metadata: null } }),
    );
    expect(r.lastChainVerification?.ok).toBe(false);
  });
});
