import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { Actor, AuthzService, UUID } from '@biovigil/contracts';
import { PermissionGuard } from './permission.guard.js';
import { attachRequestContext, readRequestContext, toServiceContext } from './request-context.js';
import { Public, RequireAccess, RequirePermission } from './require-permission.decorator.js';

class Handlers {
  @RequirePermission('m1.case.read') read() {}
  @RequireAccess('session') session() {}
  @RequireAccess('service_account') service() {}
  @Public() open() {}
  @RequireAccess('internal') probe() {}
  undeclared() {}
}

const authz: AuthzService = {
  can: async (ctx, permission) => ctx.actor.permissions.has(permission),
  assert: async () => {},
  listAuthorizedUsers: async () => [],
};

const actor = (kind: Actor['kind'], permissions: string[] = []): Actor => ({
  kind,
  id: '0190b000-0000-7000-8000-000000000001' as UUID,
  roles: [],
  permissions: new Set(permissions),
});

function exec(handler: keyof Handlers, a?: Actor, fastify = false): ExecutionContext {
  const raw = {};
  attachRequestContext(raw, {
    correlationId: 'c-1',
    locale: 'fr',
    receivedAt: '2026-11-28T14:00:00.000Z',
    ...(a ? { actor: a } : {}),
  });
  const request = fastify ? { raw } : raw;
  return {
    getHandler: () => Handlers.prototype[handler],
    getClass: () => Handlers,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const guard = new PermissionGuard(new Reflector(), authz);

describe('PermissionGuard', () => {
  it('401 sans identité, 403 sans permission, accès avec permission', async () => {
    await expect(guard.canActivate(exec('read'))).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    await expect(guard.canActivate(exec('read', actor('user')))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      guard.canActivate(exec('read', actor('user', ['m1.case.read']), true)),
    ).resolves.toBe(true);
  });

  it('accès spéciaux et refus par défaut', async () => {
    await expect(guard.canActivate(exec('open'))).resolves.toBe(true);
    await expect(guard.canActivate(exec('probe'))).resolves.toBe(true);
    await expect(guard.canActivate(exec('session', actor('user')))).resolves.toBe(true);
    await expect(guard.canActivate(exec('session', actor('service')))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(guard.canActivate(exec('service', actor('service')))).resolves.toBe(true);
    await expect(guard.canActivate(exec('undeclared', actor('user')))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('décorateurs : refusent un accès mal formé', () => {
    expect(() => RequirePermission('pas une permission')).toThrow();
    expect(() => RequireAccess('m9.x.y')).toThrow();
  });

  it('contexte de service', () => {
    const req = {};
    expect(readRequestContext(req)).toBeUndefined();
    expect(() => toServiceContext(req)).toThrow();
    attachRequestContext(req, {
      correlationId: 'c',
      locale: 'en',
      receivedAt: '2026-11-28T14:00:00.000Z',
      actor: actor('user'),
    });
    expect(toServiceContext(req).locale).toBe('en');
    expect(readRequestContext(null)).toBeUndefined();
  });
});
