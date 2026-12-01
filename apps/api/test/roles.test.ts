/**
 * RBAC en base dans l'API (lot M0-13) : endpoints des attributions de rôles, garde sur les rôles
 * en base (les rôles du jeton du bouchon sont ignorés), double approbation.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorResponseSchema, m0Api, type UUID } from '@biovigil/contracts';
import { IDENTITY_ENTITY_TYPES, syncRoleCatalog } from '@biovigil/identity/authz';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createApiApplication } from '../src/app.module.js';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';

const T0 = new Date('2026-12-01T15:00:00.000Z');

describe.skipIf(!hasDatabase)('REQ-M0-011 REQ-M0-016 : attributions de rôles par l’API', () => {
  let db: ScratchDb;
  let core: InMemoryCore;
  let app: NestFastifyApplication;
  const ids: Record<string, string> = {};

  async function user(role?: string): Promise<string> {
    const n = Math.random().toString(16).slice(2, 10);
    const u = await db.prisma.user.create({
      data: {
        oidcIssuer: 'https://idp.example.test/synthetique',
        oidcSubject: `synthetic-${n}`,
        email: `api.${n}@example.test`,
        displayName: `Utilisateur fictif ${n}`,
        status: 'active',
      },
    });
    if (role) {
      await db.prisma.userRoleAssignment.create({
        data: {
          userId: u.id,
          roleCode: role,
          validFrom: new Date('2026-11-01T00:00:00Z'),
          requestedBy: u.id,
          approvedBy: '019acb00-0000-7000-8000-0000000fffff',
        },
      });
    }
    return u.id;
  }

  beforeAll(async () => {
    db = await createScratchDb('roles');
    await syncRoleCatalog(db.prisma, new ManifestRegistry());
    core = createInMemoryCore();
    for (const t of IDENTITY_ENTITY_TYPES) core.entityTypes.register(t);
    for (const r of ['admin_system', 'qa']) ids[r] = await user(r);
    ids.target = await user();
    app = await createApiApplication({
      config: loadApiConfig({
        NODE_ENV: 'test',
        DATABASE_URL: db.url,
        OIDC_MODE: 'dev-stub',
      }),
      db: db.prisma,
      services: { audit: core.audit, events: core.events, settings: core.settings },
      now: () => T0,
    });
  });

  afterAll(async () => {
    await app?.close();
    await db?.drop();
  });

  // Le jeton déclare tous les rôles : seule la base fait foi.
  const as = (id: string) => ({
    authorization: `Bearer ${devStubToken({ sub: id as UUID, roles: ['qa', 'pv_head', 'admin_system'] })}`,
    'content-type': 'application/json',
  });
  const post = (url: string, id: string | undefined, payload: unknown) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/m0/role-assignments${url}`,
      headers: id ? as(id) : { 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });

  it('demande, refus de l’auto-approbation, approbation par une seconde personne', async () => {
    expect((await post('', undefined, {})).statusCode).toBe(401);
    const bad = await post('', ids.admin_system, { userId: ids.target, roleCode: 'qa' });
    expect(bad.statusCode).toBe(400);
    expect(errorResponseSchema.parse(bad.json()).error.code).toBe('VALIDATION');

    const created = await post('', ids.admin_system, {
      userId: ids.target,
      roleCode: 'qa',
      reason: 'Arrivée (synthétique)',
    });
    expect(created.statusCode).toBe(201);
    const view = m0Api.roleAssignmentViewSchema.parse(created.json());
    expect(view.state).toBe('pending_approval');

    const self = await post(`/${view.id}/approve`, ids.admin_system, { reason: 'moi' });
    expect(self.statusCode).toBe(403);
    // Un utilisateur sans rôle en base, malgré les rôles déclarés par son jeton.
    expect((await post(`/${view.id}/approve`, ids.target, { reason: 'moi' })).statusCode).toBe(403);

    const ok = await post(`/${view.id}/approve`, ids.qa, { reason: 'Formation vérifiée' });
    expect(ok.statusCode).toBe(200);
    expect(m0Api.roleAssignmentViewSchema.parse(ok.json())).toMatchObject({
      state: 'active',
      approvedBy: ids.qa,
    });
    const info = await app.inject({
      method: 'GET',
      url: '/api/v1/system/info',
      headers: as(ids.target!),
    });
    expect(info.statusCode).toBe(200);

    const revoked = await post(`/${view.id}/revoke`, ids.qa, { reason: 'Départ (synthétique)' });
    expect(m0Api.roleAssignmentViewSchema.parse(revoked.json()).state).toBe('revoked');
    expect(core.audit.all().map((e) => e.action)).toEqual(['create', 'grant', 'revoke']);
    expect((await post('/pas-un-uuid/approve', ids.qa, { reason: 'x' })).statusCode).toBe(400);
  });
});
