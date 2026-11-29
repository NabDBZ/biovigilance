/**
 * Sessions et politique de M0-12 dans l'API : sessions dans Redis partagées entre deux instances
 * de l'API, inactivité de 15 minutes par défaut (valeur prudente, QO-61), verrouillage après cinq
 * échecs (MFA absente) en 15 minutes, même avec une MFA ensuite. Redis local (préfixe de clés
 * propre au test), émetteur OIDC de développement. Données synthétiques.
 */
import { randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IDENTITY_ENTITY_TYPES, syncRoleCatalog } from '@biovigil/identity/authz';
import { DevOidcIssuer, OidcIdentityProvider, type DevLoginProfile } from '@biovigil/identity/oidc';
import { createInMemoryCore } from '@biovigil/testing';
import { createApiApplication } from '../src/app.module.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const CLIENT = 'biovigil-api-sessions';
const SECRET = 'secret-client-synthetique-0004';

/** Redis joignable (sinon le test est ignoré, sauf en CI). */
async function redisAvailable(): Promise<boolean> {
  const probe = new Redis(REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 0 });
  try {
    await probe.connect();
    return (await probe.ping()) === 'PONG';
  } catch {
    return false;
  } finally {
    probe.disconnect();
  }
}
const hasRedis = hasDatabase && (await redisAvailable());
if (hasDatabase && !hasRedis && process.env.CI) {
  throw new Error('Redis est requis en CI pour les tests de sessions de @biovigil/api.');
}

describe.skipIf(!hasRedis)('REQ-M0-009 REQ-M0-014 REQ-M0-015 : sessions Redis (M0-12)', () => {
  let db: ScratchDb;
  let issuer: DevOidcIssuer;
  let redis: Redis;
  const apps: NestFastifyApplication[] = [];
  let now = new Date('2026-12-01T15:00:00.000Z');
  const clock = () => now;
  const prefix = `biovigil-test-${randomBytes(4).toString('hex')}:`;

  async function user(sub: string) {
    const u = await db.prisma.user.create({
      data: {
        oidcIssuer: issuer.issuer,
        oidcSubject: sub,
        email: `${sub}@example.test`,
        displayName: `Utilisateur fictif ${sub}`,
        status: 'active',
      },
    });
    await db.prisma.userRoleAssignment.create({
      data: {
        userId: u.id,
        roleCode: 'qa',
        validFrom: new Date('2026-11-01T00:00:00Z'),
        requestedBy: u.id,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
    return u.id;
  }

  async function instance(): Promise<NestFastifyApplication> {
    const core = createInMemoryCore();
    for (const t of IDENTITY_ENTITY_TYPES) core.entityTypes.register(t);
    const app = await createApiApplication({
      config: loadApiConfig({
        NODE_ENV: 'test',
        DATABASE_URL: db.url,
        OIDC_MODE: 'dev-stub',
        WEB_BASE_URL: 'https://web.example.test',
        OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
      }),
      db: db.prisma,
      services: { audit: core.audit, events: core.events },
      now: clock,
      auth: {
        identityProvider: new OidcIdentityProvider({
          name: 'dev-oidc',
          issuer: issuer.issuer,
          clientId: CLIENT,
          clientSecret: SECRET,
          now: clock,
        }),
        redis,
      },
    });
    apps.push(app);
    return app;
  }

  const cookie = (setCookie: string | string[] | undefined, name: string) => {
    const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
    return list
      .find((x) => x.startsWith(`${name}=`))
      ?.slice(name.length + 1)
      .split(';')[0];
  };

  async function login(app: NestFastifyApplication, profile: DevLoginProfile) {
    const start = await app.inject({ method: 'GET', url: '/api/v1/m0/auth/login' });
    issuer.nextLogin(profile);
    const back = await issuer.authorize(String(start.headers.location));
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/m0/auth/callback${back.search}`,
      headers: { cookie: `bv_oidc_state=${cookie(start.headers['set-cookie'], 'bv_oidc_state')}` },
    });
    return { res, session: cookie(res.headers['set-cookie'], 'bv_session') };
  }

  const me = (app: NestFastifyApplication, token: string) =>
    app.inject({ method: 'GET', url: '/api/v1/m0/me', headers: { cookie: `bv_session=${token}` } });

  beforeAll(async () => {
    db = await createScratchDb('sessions');
    await syncRoleCatalog(db.prisma, new ManifestRegistry());
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      now: clock,
    }).start();
    redis = new Redis(REDIS_URL, { keyPrefix: prefix });
  });

  afterAll(async () => {
    for (const app of apps) await app.close();
    if (redis) {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length > 0) await redis.del(...keys.map((k) => k.slice(prefix.length)));
      redis.disconnect();
    }
    await issuer?.stop();
    await db?.drop();
  });

  it('@REQ-M0-014 session dans Redis, reconnue par une autre instance ; inactivité de 15 min', async () => {
    await user('synthetic-session');
    const a = await instance();
    const b = await instance();
    const { session } = await login(a, { sub: 'synthetic-session' });
    expect(session).toBeDefined();
    expect((await redis.keys(`${prefix}biovigil:session:s:*`)).length).toBe(1);
    // Seconde instance : même session (aucun état en mémoire du processus).
    expect((await me(b, session ?? '')).statusCode).toBe(200);
    // Inactivité de plus de 15 minutes (valeur prudente par défaut) : authentification complète.
    now = new Date(now.getTime() + 16 * 60_000);
    expect((await me(a, session ?? '')).statusCode).toBe(401);
    const events = await db.prisma.authEvent.findMany({ where: { type: 'session_timeout' } });
    expect(events).toHaveLength(1);
  });

  it('@REQ-M0-009 @REQ-M0-015 MFA obligatoire ; cinq échecs en 15 min verrouillent le compte', async () => {
    const id = await user('synthetic-locked');
    const app = apps[0] ?? (await instance());
    for (let i = 0; i < 5; i++) {
      const r = await login(app, { sub: 'synthetic-locked', amr: ['pwd'] });
      expect(r.session).toBeUndefined();
    }
    // Même avec la MFA, le compte reste verrouillé (verrou partagé dans Redis).
    const locked = await login(apps[1] ?? app, { sub: 'synthetic-locked' });
    expect(locked.session).toBeUndefined();
    const last = await db.prisma.authEvent.findFirst({
      where: { userId: id },
      orderBy: { id: 'desc' },
    });
    expect(last?.detail).toMatchObject({ reason: 'account_locked' });
    expect((await redis.keys(`${prefix}biovigil:auth:lockout:lock:*`)).length).toBe(1);
  });
});
