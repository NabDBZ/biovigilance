// Jetons globaux du socle (décision 2026-11-29b) et trace des recherches (DC-M3-03) : services
// injectables par les modules métier ; `PrismaSearchRecordService` en ajout seul, audité, paginé.
import {
  CORE_SERVICE_TOKENS,
  type SearchRecordService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CORE_HOLIDAYS_TOKEN } from '../src/m0-core/core.module/platform-tokens.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

describe.skipIf(!hasDatabase)('Jetons globaux du socle et SearchRecordService', () => {
  let env: PlatformTestEnv;
  let reader: UUID;

  beforeAll(async () => {
    env = await createPlatformTestEnv('tokens', {
      app: { tasks: true, deadlines: true, referentials: true },
    });
    reader = await env.user('pv_specialist');
  }, 120_000);
  afterAll(async () => {
    await env?.close();
  });

  it('les jetons du socle sont résolus sans import du module propriétaire', () => {
    for (const token of [
      CORE_SERVICE_TOKENS.audit,
      CORE_SERVICE_TOKENS.events,
      CORE_SERVICE_TOKENS.authz,
      CORE_SERVICE_TOKENS.storage,
      CORE_SERVICE_TOKENS.settings,
      CORE_SERVICE_TOKENS.transactions,
      CORE_SERVICE_TOKENS.clock,
      CORE_SERVICE_TOKENS.deadlines,
      CORE_SERVICE_TOKENS.tasks,
      CORE_SERVICE_TOKENS.searchRecords,
      CORE_HOLIDAYS_TOKEN,
    ]) {
      expect(env.app.get(token, { strict: false }), token).toBeDefined();
    }
  });

  it('@REQ-M0-003 trace des recherches : création auditée dans la transaction, lecture paginée', async () => {
    const svc = env.app.get<SearchRecordService>(CORE_SERVICE_TOKENS.searchRecords, {
      strict: false,
    });
    const ctx = {
      actor: {
        kind: 'user' as const,
        id: reader,
        roles: ['pv_specialist'],
        permissions: new Set<string>(),
      },
      locale: 'fr' as const,
      correlationId: 'tokens-test',
    };
    const ids: UUID[] = [];
    for (let i = 0; i < 3; i++) {
      const { id } = await env.db.prisma.$transaction((tx) =>
        svc.create(
          { ...ctx, tx: tx as unknown as TxClient },
          {
            source: 'literature',
            sourceModule: 'm3',
            query: `SYNTH stratégie ${i}`,
            runAt: new Date(Date.UTC(2026, 10, 20 + i)).toISOString(),
            resultsCount: i,
          },
        ),
      );
      ids.push(id);
    }
    const audits = await env.db.prisma.auditEvent.count({
      where: { entityType: 'search_record', entityId: { in: ids } },
    });
    expect(audits).toBe(3);
    const first = await svc.list(ctx, { sourceModule: 'm3' }, { limit: 2 });
    expect(first.items.map((r) => r.query)).toEqual(['SYNTH stratégie 2', 'SYNTH stratégie 1']);
    expect(first.nextCursor).toBeDefined();
    const second = await svc.list(
      ctx,
      { sourceModule: 'm3' },
      { limit: 2, cursor: first.nextCursor ?? '' },
    );
    expect(second.items.map((r) => r.query)).toEqual(['SYNTH stratégie 0']);
    expect(second.nextCursor).toBeUndefined();
    await expect(
      svc.create(ctx as never, {
        source: 'literature',
        sourceModule: 'm3',
        query: 'x',
        runAt: new Date().toISOString(),
        resultsCount: 0,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});
