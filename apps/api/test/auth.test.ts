/**
 * Connexion OIDC de bout en bout (lot M0-11) avec l'émetteur OIDC de développement en processus
 * (code + PKCE, JWKS local) : sessions, `/me`, déconnexion, refus d'un compte désactivé, MFA
 * obligatoire, journal `auth_events`. Données synthétiques ; l'adaptateur Entra ID n'est pas
 * testé contre un vrai locataire (P-05).
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api } from '@biovigil/contracts';
import { IDENTITY_ENTITY_TYPES, syncRoleCatalog } from '@biovigil/identity/authz';
import { DevOidcIssuer, OidcIdentityProvider, type DevLoginProfile } from '@biovigil/identity/oidc';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createApiApplication } from '../src/app.module.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';

const WEB = 'https://web.example.test';
const CLIENT = 'biovigil-api-test';
const SECRET = 'secret-client-synthetique-0001';

describe.skipIf(!hasDatabase)(
  'REQ-M0-009 REQ-M0-013 REQ-M0-015 : connexion OIDC (code + PKCE)',
  () => {
    let db: ScratchDb;
    let core: InMemoryCore;
    let issuer: DevOidcIssuer;
    let app: NestFastifyApplication;
    let now = new Date('2026-12-01T15:00:00.000Z');
    const clock = () => now;
    const advance = (ms: number) => (now = new Date(now.getTime() + ms));
    const users: Record<string, string> = {};

    async function user(
      sub: string,
      status: 'active' | 'suspended' | 'deactivated',
      role?: string,
    ) {
      const u = await db.prisma.user.create({
        data: {
          oidcIssuer: issuer.issuer,
          oidcSubject: sub,
          email: `${sub}@example.test`,
          displayName: `Utilisateur fictif ${sub}`,
          status,
          ...(status === 'deactivated' ? { deactivatedAt: new Date('2026-11-20T00:00:00Z') } : {}),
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
      db = await createScratchDb('auth');
      await syncRoleCatalog(db.prisma, new ManifestRegistry());
      issuer = await new DevOidcIssuer({
        clientId: CLIENT,
        clientSecret: SECRET,
        now: clock,
      }).start();
      core = createInMemoryCore();
      for (const t of IDENTITY_ENTITY_TYPES) core.entityTypes.register(t);
      users.qa = await user('synthetic-qa', 'active', 'qa');
      users.off = await user('synthetic-off', 'deactivated', 'qa');
      users.paused = await user('synthetic-paused', 'suspended');
      app = await createApiApplication({
        config: loadApiConfig({
          NODE_ENV: 'test',
          DATABASE_URL: db.url,
          OIDC_MODE: 'dev-stub',
          WEB_BASE_URL: WEB,
          OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
        }),
        db: db.prisma,
        services: { audit: core.audit, events: core.events, settings: core.settings },
        now: clock,
        auth: {
          identityProvider: new OidcIdentityProvider({
            name: 'dev-oidc',
            issuer: issuer.issuer,
            clientId: CLIENT,
            clientSecret: SECRET,
            now: clock,
          }),
        },
      });
    });

    afterAll(async () => {
      await app?.close();
      await issuer?.stop();
      await db?.drop();
    });

    const cookieValue = (setCookie: string | string[] | undefined, name: string) => {
      const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
      const c = list.find((x) => x.startsWith(`${name}=`));
      return c ? { raw: c, value: c.slice(name.length + 1).split(';')[0] ?? '' } : undefined;
    };

    /** Parcours complet du navigateur ; renvoie la réponse du retour OIDC et le jeton de session. */
    async function login(
      profile: DevLoginProfile,
      opts: { returnTo?: string; stateCookie?: boolean } = {},
    ) {
      const start = await app.inject({
        method: 'GET',
        url: `/api/v1/m0/auth/login${opts.returnTo ? `?returnTo=${encodeURIComponent(opts.returnTo)}` : ''}`,
      });
      expect(start.statusCode).toBe(302);
      const state = cookieValue(start.headers['set-cookie'], 'bv_oidc_state');
      expect(state?.raw).toMatch(/HttpOnly; SameSite=Lax/);
      issuer.nextLogin(profile);
      const back = await issuer.authorize(String(start.headers.location));
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/m0/auth/callback${back.search}`,
        headers:
          opts.stateCookie === false ? {} : { cookie: `bv_oidc_state=${state?.value ?? ''}` },
      });
      expect(res.statusCode).toBe(302);
      const session = cookieValue(res.headers['set-cookie'], 'bv_session');
      return { start, res, location: String(res.headers.location), session };
    }

    const me = (token: string) =>
      app.inject({
        method: 'GET',
        url: '/api/v1/m0/me',
        headers: { cookie: `bv_session=${token}` },
      });

    const authEvents = (userId?: string) =>
      db.prisma.authEvent.findMany({ where: userId ? { userId } : {}, orderBy: { id: 'asc' } });

    it('première connexion : compte provisionné `pending_activation`, sans rôle, audité', async () => {
      const r = await login(
        { sub: 'synthetic-new', email: 'nouveau@example.test', name: 'Nouvel utilisateur fictif' },
        { returnTo: '/documents' },
      );
      expect(r.location).toBe(`${WEB}/documents`);
      expect(r.session?.raw).toMatch(
        /^bv_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict$/,
      );
      const start = new URL(String(r.start.headers.location));
      expect(start.searchParams.get('code_challenge_method')).toBe('S256');
      const res = await me(r.session?.value ?? '');
      expect(res.statusCode).toBe(200);
      const body = m0Api.meResponseSchema.parse(res.json());
      expect(body).toMatchObject({ status: 'pending_activation', roles: [], permissions: [] });
      const created = core.audit.all().filter((e) => e.entityId === body.id);
      expect(created.map((e) => e.action)).toEqual(['create']);
      // Les PII du compte sont chiffrées dans l'audit (simulacre : enveloppe factice).
      expect(JSON.stringify(created[0]?.after)).not.toContain('nouveau@example.test');
      expect(core.events.published().map((e) => e.name)).toEqual([
        'core.user.provisioned',
        'core.user.logged_in',
      ]);
      // REQ-M0-013 : un identifiant individuel par utilisateur ; la seconde connexion le retrouve.
      const again = await login({ sub: 'synthetic-new', email: 'nouveau@example.test', name: 'x' });
      expect(m0Api.meResponseSchema.parse((await me(again.session?.value ?? '')).json()).id).toBe(
        body.id,
      );
      expect(await db.prisma.user.count({ where: { oidcSubject: 'synthetic-new' } })).toBe(1);
    });

    it('compte actif : rôles et permissions de la base, accès aux endpoints protégés', async () => {
      const r = await login({ sub: 'synthetic-qa' }, { returnTo: '//evil.example.test' });
      expect(r.location).toBe(`${WEB}/`);
      const token = r.session?.value ?? '';
      const body = m0Api.meResponseSchema.parse((await me(token)).json());
      expect(body.roles).toEqual(['employee', 'qa']);
      expect(body.permissions).toContain('core.system.info');
      const info = await app.inject({
        method: 'GET',
        url: '/api/v1/system/info',
        headers: { cookie: `bv_session=${token}` },
      });
      expect(info.statusCode).toBe(200);
      const patched = await app.inject({
        method: 'PATCH',
        url: '/api/v1/m0/me',
        headers: { cookie: `bv_session=${token}`, 'content-type': 'application/json' },
        payload: JSON.stringify({ locale: 'en' }),
      });
      expect(m0Api.meResponseSchema.parse(patched.json()).locale).toBe('en');
      expect(core.audit.all().at(-1)).toMatchObject({ action: 'update', entityId: users.qa });
      const events = await authEvents(users.qa);
      expect(events.at(-1)).toMatchObject({ type: 'login_success', sessionId: expect.any(String) });
      expect(events.at(-1)?.detail).toMatchObject({ mfa: true });
    });

    it('REQ-M0-009 : connexion sans MFA refusée et journalisée (mfa_missing)', async () => {
      const r = await login({ sub: 'synthetic-qa', amr: ['pwd'] });
      expect(r.location).toBe(`${WEB}/login?error=mfa_missing`);
      expect(r.session).toBeUndefined();
      expect((await authEvents(users.qa)).at(-1)).toMatchObject({ type: 'mfa_missing' });
    });

    it('compte désactivé ou suspendu : connexion refusée', async () => {
      for (const [sub, id] of [
        ['synthetic-off', users.off],
        ['synthetic-paused', users.paused],
      ] as const) {
        const r = await login({ sub });
        expect(r.location).toBe(`${WEB}/login?error=account_disabled`);
        expect(r.session).toBeUndefined();
        expect((await authEvents(id)).at(-1)).toMatchObject({
          type: 'login_failure',
          detail: { reason: 'account_disabled' },
        });
      }
    });

    it('compte désactivé pendant une session : la session est fermée', async () => {
      const id = await user('synthetic-leaving', 'active', 'pv_specialist');
      const r = await login({ sub: 'synthetic-leaving' });
      const token = r.session?.value ?? '';
      expect((await me(token)).statusCode).toBe(200);
      await db.prisma.user.update({
        where: { id },
        data: { status: 'deactivated', deactivatedAt: now },
      });
      const res = await me(token);
      expect(res.statusCode).toBe(401);
      expect(String(res.headers['set-cookie'])).toMatch(/^bv_session=; .*Max-Age=0/);
      expect((await authEvents(id)).at(-1)).toMatchObject({
        type: 'logout',
        detail: { reason: 'account_disabled' },
      });
    });

    it('REQ-M0-015 : 3 échecs puis 1 succès journalisés, durée de session à la déconnexion', async () => {
      const id = await user('synthetic-journal', 'active', 'regulatory_affairs');
      const before = await authEvents();
      // 1) état absent du navigateur ; 2) refus de l'IdP ; 3) jeton altéré (nonce).
      expect((await login({ sub: 'synthetic-journal' }, { stateCookie: false })).location).toBe(
        `${WEB}/login?error=state_invalid`,
      );
      expect((await login({ sub: 'synthetic-journal', deny: true })).location).toBe(
        `${WEB}/login?error=idp_error`,
      );
      expect((await login({ sub: 'synthetic-journal', tamper: { nonce: 'x' } })).location).toBe(
        `${WEB}/login?error=nonce_mismatch`,
      );
      const ok = await login({ sub: 'synthetic-journal' });
      const added = (await authEvents()).slice(before.length);
      expect(added.map((e) => e.type)).toEqual([
        'login_failure',
        'login_failure',
        'login_failure',
        'login_success',
      ]);
      expect(added.every((e) => e.at instanceof Date)).toBe(true);
      expect(added.at(-1)?.userId).toBe(id);

      advance(5 * 60_000);
      const out = await app.inject({
        method: 'POST',
        url: '/api/v1/m0/auth/logout',
        headers: { cookie: `bv_session=${ok.session?.value ?? ''}` },
      });
      expect(out.statusCode).toBe(200);
      expect(out.json()).toMatchObject({
        endSessionUrl: expect.stringContaining(`${issuer.issuer}/logout`),
      });
      expect(String(out.headers['set-cookie'])).toMatch(/Max-Age=0/);
      expect((await authEvents(id)).at(-1)).toMatchObject({
        type: 'logout',
        sessionDurationSec: 300,
      });
      expect((await me(ok.session?.value ?? '')).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url: '/api/v1/m0/auth/logout' })).statusCode).toBe(
        401,
      );
    });

    it('rotation du jeton de session ; expiration après inactivité', async () => {
      const id = await user('synthetic-rotation', 'active', 'pv_specialist');
      const r = await login({ sub: 'synthetic-rotation' });
      const first = r.session?.value ?? '';
      advance(11 * 60_000);
      const res = await me(first);
      expect(res.statusCode).toBe(200);
      const rotated = cookieValue(res.headers['set-cookie'], 'bv_session');
      expect(rotated?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(rotated?.value).not.toBe(first);
      expect((await me(first)).statusCode).toBe(401);
      expect((await me(rotated?.value ?? '')).statusCode).toBe(200);
      advance(16 * 60_000);
      expect((await me(rotated?.value ?? '')).statusCode).toBe(401);
      expect((await authEvents(id)).at(-1)).toMatchObject({ type: 'session_timeout' });
    });

    it('retour OIDC sans paramètres ou cookie de session inconnu', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/v1/m0/auth/callback' });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`${WEB}/login?error=state_invalid`);
      expect((await me('inconnu')).statusCode).toBe(401);
      expect((await app.inject({ method: 'GET', url: '/api/v1/m0/me' })).statusCode).toBe(401);
    });
  },
);
