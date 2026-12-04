// IA-01 L3 : module Nest des sources IA — résolution par les jetons du socle, routes de lecture
// déclarées, permission exigée et refus tant que le flag `m2.ai.asr_drafting.enabled` est faux.
import 'reflect-metadata';
import { CORE_SERVICE_TOKENS, type RequestContext } from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import { ROUTE_ACCESS_METADATA, attachRequestContext } from '@biovigil/identity/guard';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AI_SOURCES_SERVICE, AiSourcesController, AiSourcesModule } from './ai-sources.module.js';
import type { AiSourcesService } from './ingestion.service.js';
import { fakePlatform, serviceCtx } from './test-support/memory.js';

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2026-12-04T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

async function compile(enabled: boolean) {
  const { platform } = fakePlatform({ enabled });
  @Global()
  @Module({
    providers: [
      { provide: CORE_SERVICE_TOKENS.clock, useValue: platform.clock },
      { provide: CORE_SERVICE_TOKENS.transactions, useValue: platform.transactions },
      { provide: CORE_SERVICE_TOKENS.audit, useValue: platform.audit },
      { provide: CORE_SERVICE_TOKENS.authz, useValue: platform.authz },
      { provide: CORE_SERVICE_TOKENS.settings, useValue: platform.settings },
    ],
    exports: [
      CORE_SERVICE_TOKENS.clock,
      CORE_SERVICE_TOKENS.transactions,
      CORE_SERVICE_TOKENS.audit,
      CORE_SERVICE_TOKENS.authz,
      CORE_SERVICE_TOKENS.settings,
    ],
  })
  class FakeCore {}
  return Test.createTestingModule({
    imports: [FakeCore, AiSourcesModule.forRoot({ db: {} })],
  }).compile();
}

describe('IA-01 L3 module Nest des sources', () => {
  it('se résout ; routes protégées par la permission de lecture', async () => {
    const ref = await compile(true);
    expect(ref.get<AiSourcesService>(AI_SOURCES_SERVICE)).toBeTruthy();
    const proto = AiSourcesController.prototype;
    for (const m of [proto.list, proto.passage]) {
      expect(Reflect.getMetadata(ROUTE_ACCESS_METADATA, m)).toBe(
        aiSources.AI_SOURCE_READ_PERMISSION,
      );
    }
    expect(aiSources.AI_SOURCE_ROUTES.every((r) => r.access === 'm2.ai_draft.read')).toBe(true);
  });

  it('flag désactivé : la lecture est refusée (module monté mais inerte)', async () => {
    const ref = await compile(false);
    const c = ref.get(AiSourcesController);
    const ctx = serviceCtx([aiSources.AI_SOURCE_READ_PERMISSION]);
    await expect(c.passage('019acb00-0000-7000-9000-00000000a399', req(ctx))).rejects.toMatchObject(
      { code: 'INVALID_STATE', i18nKey: 'm2.errors.ai_disabled' },
    );
    await expect(c.list('not-a-uuid', {}, req(ctx))).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('flag activé : identifiant invalide refusé par validation', async () => {
    const ref = await compile(true);
    const c = ref.get(AiSourcesController);
    const ctx = serviceCtx([aiSources.AI_SOURCE_READ_PERMISSION]);
    await expect(c.list('not-a-uuid', {}, req(ctx))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(c.list('not-a-uuid', { limit: '0' }, req(ctx))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
