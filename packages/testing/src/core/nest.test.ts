import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import type { AuthzService } from '@biovigil/contracts';
import { createInMemoryCore } from './create-core.js';
import { CORE_SERVICE_TOKENS, CoreTestingModule, IN_MEMORY_CORE_TOKEN } from './nest.js';

@Injectable()
class NeedsAuthz {
  constructor(@Inject(CORE_SERVICE_TOKENS.authz) readonly authz: AuthzService) {}
}

@Module({ providers: [NeedsAuthz], exports: [NeedsAuthz] })
class ConsumerModule {}

describe('CoreTestingModule', () => {
  it('injecte les simulacres sous les jetons de M0', async () => {
    const core = createInMemoryCore();
    const moduleRef = await Test.createTestingModule({
      imports: [CoreTestingModule.forRoot({ core }), ConsumerModule],
    }).compile();
    expect(moduleRef.get(NeedsAuthz).authz).toBe(core.authz);
    expect(moduleRef.get(IN_MEMORY_CORE_TOKEN)).toBe(core);
    // Services de plateforme (les services métier sont fournis par `@biovigil/testing/business`).
    const platform = [
      'audit',
      'events',
      'authz',
      'storage',
      'pii',
      'transferGuard',
      'settings',
      'referentials',
      'clock',
    ] as const;
    for (const name of platform) expect(moduleRef.get(CORE_SERVICE_TOKENS[name])).toBeDefined();
    expect(moduleRef.get(CORE_SERVICE_TOKENS.clock)).toBe(core.clock);
    await moduleRef.close();
  });

  it('crée un cœur si aucun n’est fourni', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreTestingModule.forRoot()],
    }).compile();
    expect(moduleRef.get(CORE_SERVICE_TOKENS.audit)).toBeDefined();
    await moduleRef.close();
  });
});
