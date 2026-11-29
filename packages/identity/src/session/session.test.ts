/**
 * Inactivité, MFA, verrouillage et sessions Redis (lot M0-12) : unités, puis parcours de connexion
 * réel (`OidcLoginService` + `DevOidcIssuer` + PostgreSQL + Redis). Données synthétiques.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { PermissionCatalog, PrismaAuthzService, syncRoleCatalog } from '../authz/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../authz/test-support/scratch-db.js';
import {
  DevOidcIssuer,
  InMemorySessionStore,
  OidcIdentityProvider,
  OidcLoginService,
  type DevLoginProfile,
  type SessionStore,
} from '../oidc/index.js';
import {
  DEFAULT_IDLE_TIMEOUT_MINUTES,
  InMemoryLoginLockout,
  RedisLoginLockout,
  RedisSessionStore,
  idleTimeoutFromSettings,
  idleTimeoutMs,
  sessionPolicyOptions,
  type LoginLockout,
} from './index.js';

const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
const MIN = 60_000;

describe('politique de session', () => {
  it('@REQ-M0-014 inactivité : 15 min par défaut, valeur paramétrée bornée à [1, 60] min', async () => {
    expect(DEFAULT_IDLE_TIMEOUT_MINUTES).toBe(15);
    expect(idleTimeoutMs(undefined)).toBe(15 * MIN);
    expect(idleTimeoutMs(5)).toBe(5 * MIN);
    expect(idleTimeoutMs(0)).toBe(15 * MIN);
    expect(idleTimeoutMs(600)).toBe(15 * MIN);
    expect(idleTimeoutMs('10')).toBe(15 * MIN);
    const settings = { get: async () => 10 } as never;
    expect(await idleTimeoutFromSettings(settings)()).toBe(10 * MIN);
    const broken = { get: async () => Promise.reject(new Error('indisponible')) } as never;
    expect(await idleTimeoutFromSettings(broken)()).toBe(15 * MIN);
    expect(sessionPolicyOptions({ lockout: new InMemoryLoginLockout() }).requireMfa).toBe(true);
  });

  it('verrouillage en mémoire : 5 échecs en 15 min, verrou de 15 min, remise à zéro', async () => {
    let now = new Date('2026-12-01T15:00:00Z');
    const lockout = new InMemoryLoginLockout({}, () => now);
    for (let i = 1; i <= 4; i += 1) {
      expect((await lockout.registerFailure('user:a')).lockedUntil).toBeUndefined();
      now = new Date(now.getTime() + MIN);
    }
    // Hors fenêtre : les échecs anciens ne comptent plus.
    now = new Date(now.getTime() + 15 * MIN);
    expect((await lockout.registerFailure('user:a')).failures).toBe(1);
    for (let i = 0; i < 3; i += 1) await lockout.registerFailure('user:a');
    const fifth = await lockout.registerFailure('user:a');
    expect(fifth.lockedUntil?.getTime()).toBe(now.getTime() + 15 * MIN);
    expect(await lockout.lockedUntil('user:a')).toEqual(fifth.lockedUntil);
    expect(await lockout.lockedUntil('user:b')).toBeUndefined();
    now = new Date(now.getTime() + 15 * MIN + 1);
    expect(await lockout.lockedUntil('user:a')).toBeUndefined();
    await lockout.registerFailure('user:c');
    await lockout.reset('user:c');
    expect((await lockout.registerFailure('user:c')).failures).toBe(1);
  });
});

describe.skipIf(!REDIS_URL)('Redis : sessions et verrouillage', () => {
  const redis = REDIS_URL ? new Redis(REDIS_URL) : undefined;
  const prefix = `biovigil:test:m012:${Date.now()}:`;
  afterAll(async () => {
    if (redis) {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length) await redis.del(...keys);
      await redis.quit();
    }
  });

  it('@REQ-M0-013 sessions : jeton jamais stocké, rotation, fermeture par utilisateur, état à usage unique', async () => {
    if (!redis) return;
    const store = new RedisSessionStore(redis, { prefix });
    const t0 = new Date('2026-12-01T15:00:00Z');
    const base = {
      userId: 'u-1',
      issuer: 'https://idp.example.test',
      subject: 'synthetic-sub',
      createdAt: t0,
      lastSeenAt: t0,
      rotatedAt: t0,
      authTime: t0,
      amr: ['pwd', 'mfa'],
      mfa: true,
    };
    const { token, session } = await store.create(base);
    const all = await redis.keys(`${prefix}*`);
    expect(all.some((k) => k.includes(token))).toBe(false);
    expect((await store.find(token))?.id).toBe(session.id);
    const t1 = new Date(t0.getTime() + MIN);
    await store.touch(token, t1);
    expect((await store.find(token))?.lastSeenAt).toEqual(t1);
    const rotated = await store.rotate(token, t1);
    expect(rotated).toBeDefined();
    expect(await store.find(token)).toBeUndefined();
    expect((await store.find(rotated ?? ''))?.id).toBe(session.id);
    const second = await store.create(base);
    expect((await store.destroyForUser('u-1')).map((s) => s.id).sort()).toEqual(
      [session.id, second.session.id].sort(),
    );
    expect(await store.find(rotated ?? '')).toBeUndefined();
    await store.savePending({
      url: 'https://idp.example.test/authorize',
      state: 'etat-synthetique-0001',
      nonce: 'n',
      codeVerifier: 'v',
      redirectUri: 'https://api.example.test/callback',
      purpose: 'login',
      createdAt: new Date(),
      returnTo: '/',
    });
    expect((await store.takePending('etat-synthetique-0001'))?.nonce).toBe('n');
    expect(await store.takePending('etat-synthetique-0001')).toBeUndefined();
    const third = await store.create(base);
    expect((await store.destroy(third.token))?.id).toBe(third.session.id);
    expect(await store.destroy(third.token)).toBeUndefined();
  });

  it('verrouillage Redis : 5 échecs en 15 min', async () => {
    if (!redis) return;
    let now = new Date('2026-12-01T15:00:00Z');
    const lockout = new RedisLoginLockout(redis, { prefix, now: () => now });
    for (let i = 0; i < 4; i += 1) {
      expect((await lockout.registerFailure('user:r')).lockedUntil).toBeUndefined();
    }
    const fifth = await lockout.registerFailure('user:r');
    expect(fifth.failures).toBe(5);
    expect(fifth.lockedUntil?.getTime()).toBe(now.getTime() + 15 * MIN);
    expect(await lockout.lockedUntil('user:r')).toBeDefined();
    now = new Date(now.getTime() + 15 * MIN + 1);
    expect(await lockout.lockedUntil('user:r')).toBeUndefined();
    await lockout.registerFailure('user:s');
    await lockout.reset('user:s');
    expect((await lockout.registerFailure('user:s')).failures).toBe(1);
  });
});

describe.skipIf(!hasDatabase)('connexion : MFA, verrouillage, inactivité (PostgreSQL)', () => {
  let db: ScratchDb;
  let issuer: DevOidcIssuer;
  let provider: OidcIdentityProvider;
  let authz: PrismaAuthzService;
  let now = new Date('2026-12-01T15:00:00.000Z');
  const clock = () => now;
  const advance = (ms: number) => (now = new Date(now.getTime() + ms));
  const redis = REDIS_URL ? new Redis(REDIS_URL) : undefined;
  const prefix = `biovigil:test:m012login:${Date.now()}:`;
  let idleMinutes: unknown = undefined;

  beforeAll(async () => {
    db = await createScratchDb('session');
    const catalog = new PermissionCatalog();
    await syncRoleCatalog(db.prisma, catalog);
    authz = new PrismaAuthzService({ db: db.prisma, catalog, now: clock });
    issuer = await new DevOidcIssuer({ clientId: 'biovigil-m012', now: clock }).start();
    provider = new OidcIdentityProvider({
      name: 'dev-oidc',
      issuer: issuer.issuer,
      clientId: 'biovigil-m012',
      now: clock,
    });
  });

  afterAll(async () => {
    await issuer?.stop();
    await db?.drop();
    if (redis) {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length) await redis.del(...keys);
      await redis.quit();
    }
  });

  async function createUser(sub: string) {
    const u = await db.prisma.user.create({
      data: {
        oidcIssuer: issuer.issuer,
        oidcSubject: sub,
        email: `${sub}@example.test`,
        displayName: `Utilisateur fictif ${sub}`,
        status: 'active',
      },
    });
    return u.id;
  }

  function service(
    sessions: SessionStore,
    lockout: LoginLockout = new InMemoryLoginLockout({}, clock),
  ) {
    return new OidcLoginService({
      db: db.prisma,
      provider,
      sessions,
      authz,
      now: clock,
      options: {
        redirectUri: 'https://api.example.test/api/v1/m0/auth/callback',
        ...sessionPolicyOptions({
          settings: { get: async () => idleMinutes } as never,
          lockout,
        }),
      },
    });
  }

  async function login(svc: OidcLoginService, profile: DevLoginProfile) {
    const { url, state } = await svc.beginLogin({});
    issuer.nextLogin(profile);
    const back = await issuer.authorize(url);
    return svc.completeLogin({
      state: back.searchParams.get('state') ?? '',
      code: back.searchParams.get('code') ?? '',
      browserState: state,
      meta: { ip: '127.0.0.1', userAgent: 'vitest' },
    });
  }

  const events = (userId: string) =>
    db.prisma.authEvent.findMany({ where: { userId }, orderBy: { id: 'asc' } });

  it('@REQ-M0-009 @REQ-M0-015 jeton sans MFA refusé et journalisé', async () => {
    const id = await createUser('synthetic-nomfa');
    const svc = service(new InMemorySessionStore(clock));
    const r = await login(svc, { sub: 'synthetic-nomfa', amr: ['pwd'] });
    expect(r).toEqual({ ok: false, reason: 'mfa_missing' });
    expect((await events(id)).at(-1)).toMatchObject({ type: 'mfa_missing' });
    // Contexte d'authentification seul, sans `amr=mfa` et sans politique `acrs` : refusé.
    const r2 = await login(svc, { sub: 'synthetic-nomfa', amr: ['pwd'], acrs: ['c1'] });
    expect(r2.ok).toBe(false);
  });

  it('verrouillage après 5 échecs en 15 min ; reprise après 15 min (journal auth_events)', async () => {
    const id = await createUser('synthetic-lock');
    const lockout = redis
      ? new RedisLoginLockout(redis, { prefix, now: clock })
      : new InMemoryLoginLockout({}, clock);
    const svc = service(new InMemorySessionStore(clock), lockout);
    for (let i = 0; i < 5; i += 1) {
      expect((await login(svc, { sub: 'synthetic-lock', amr: ['pwd'] })).ok).toBe(false);
      advance(MIN);
    }
    const last = (await events(id)).at(-1);
    expect(last?.detail).toMatchObject({ reason: 'mfa_missing', failures: 5 });
    expect(last?.detail).toHaveProperty('lockedUntil');
    // Même avec la MFA, le compte reste verrouillé.
    expect(await login(svc, { sub: 'synthetic-lock' })).toEqual({
      ok: false,
      reason: 'account_locked',
    });
    expect((await events(id)).at(-1)).toMatchObject({
      type: 'login_failure',
      detail: { reason: 'account_locked' },
    });
    advance(15 * MIN);
    const ok = await login(svc, { sub: 'synthetic-lock' });
    expect(ok.ok).toBe(true);
    expect((await events(id)).at(-1)?.type).toBe('login_success');
  });

  it('@REQ-M0-014 inactivité paramétrable : session fermée, reprise par authentification complète', async () => {
    const id = await createUser('synthetic-idle');
    const sessions: SessionStore = redis
      ? new RedisSessionStore(redis, { prefix, now: clock })
      : new InMemorySessionStore(clock);
    const svc = service(sessions);
    idleMinutes = undefined;
    const r = await login(svc, { sub: 'synthetic-idle' });
    if (!r.ok) throw new Error('connexion attendue');
    advance(15 * MIN);
    const alive = await svc.authenticate(r.token);
    expect(alive.session?.id).toBe(r.session.id);
    // Rotation périodique du jeton (anti-fixation) : l'ancien jeton n'est plus valide.
    const token = alive.rotatedToken ?? r.token;
    advance(15 * MIN + 1);
    expect(await svc.authenticate(token)).toEqual({ ended: true });
    const timeout = (await events(id)).at(-1);
    expect(timeout).toMatchObject({ type: 'session_timeout', detail: { reason: 'idle' } });
    expect(timeout?.sessionDurationSec).toBe(30 * 60);
    // La session ne revit pas : il faut une nouvelle authentification complète.
    expect(await svc.authenticate(token)).toEqual({ ended: true });

    idleMinutes = 5;
    const r2 = await login(svc, { sub: 'synthetic-idle' });
    if (!r2.ok) throw new Error('connexion attendue');
    advance(5 * MIN + 1);
    expect(await svc.authenticate(r2.token)).toEqual({ ended: true });
    idleMinutes = undefined;
  });
});
