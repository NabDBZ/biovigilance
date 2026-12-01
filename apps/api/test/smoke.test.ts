/**
 * Test de fumée : l'API **réelle** assemblée par `assembleApi` (même chemin que `main.ts`) à
 * partir d'un environnement de développement, sur une base jetable migrée, écoutant sur un port
 * HTTP : santé, endpoint protégé (401 sans identité, 200 avec), connexion OIDC par l'émetteur de
 * développement, et modules D1 montés (signatures, référentiels, tâches, échéances,
 * notifications). REQ-M0-003. Données synthétiques ; KEK et clés locales éphémères.
 */
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { assembleApi, type ApiRuntime } from '../src/m0-core/platform/bootstrap.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';

const CLIENT = 'biovigil-smoke';
const SECRET = 'secret-client-synthetique-0005';

describe.skipIf(!hasDatabase)('REQ-M0-003 : test de fumée de l’API réelle', () => {
  let db: ScratchDb;
  let issuer: DevOidcIssuer;
  let runtime: ApiRuntime;
  let root: string;
  let base = '';

  beforeAll(async () => {
    db = await createScratchDb('smoke');
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-smoke-'));
    issuer = await new DevOidcIssuer({ clientId: CLIENT, clientSecret: SECRET }).start();
    runtime = await assembleApi(
      {
        NODE_ENV: 'development',
        DATABASE_URL: db.url,
        OIDC_MODE: 'dev-stub',
        DEV_OIDC_ISSUER_URL: issuer.issuer,
        OIDC_CLIENT_ID: CLIENT,
        OIDC_CLIENT_SECRET: SECRET,
        OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
        WEB_BASE_URL: 'http://localhost:3000',
        PII_LOCAL_KEKS: `kek-smoke:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-smoke',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-smoke',
        STORAGE_LOCAL_ROOT: root,
        STORAGE_LOCAL_SIGNING_KEY: randomBytes(32).toString('hex'),
      },
      { logger: { log: () => undefined, warn: () => undefined } },
    );
    await runtime.app.listen({ port: 0, host: '127.0.0.1' });
    const address = runtime.app.getHttpServer().address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;
  }, 120_000);

  afterAll(async () => {
    await runtime?.close();
    await issuer?.stop();
    await db?.drop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('@REQ-M0-003 santé, endpoint protégé, connexion OIDC et modules D1 montés', async () => {
    const health = await fetch(`${base}/api/v1/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });

    // Protégé : refus sans identité, accès avec une identité (bouchon de développement).
    expect((await fetch(`${base}/api/v1/system/info`)).status).toBe(401);
    const user = await db.prisma.user.create({
      data: {
        oidcIssuer: issuer.issuer,
        oidcSubject: 'synthetic-qa',
        email: 'qa.smoke@example.test',
        displayName: 'Utilisateur fictif qa',
        status: 'active',
      },
    });
    await db.prisma.userRoleAssignment.create({
      data: {
        userId: user.id,
        roleCode: 'qa',
        validFrom: new Date('2026-01-01T00:00:00Z'),
        requestedBy: user.id,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
    const info = await fetch(`${base}/api/v1/system/info`, {
      headers: { authorization: `Bearer ${devStubToken({ sub: user.id, roles: ['qa'] })}` },
    });
    expect(info.status).toBe(200);

    // Connexion OIDC (émetteur de développement, MFA simulée) puis `/me` avec la session.
    const start = await fetch(`${base}/api/v1/m0/auth/login`, { redirect: 'manual' });
    const state = (start.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    issuer.nextLogin({ sub: 'synthetic-qa' });
    const back = await issuer.authorize(start.headers.get('location') ?? '');
    const callback = await fetch(`${base}/api/v1/m0/auth/callback${back.search}`, {
      redirect: 'manual',
      headers: { cookie: state },
    });
    const session = (callback.headers.getSetCookie?.() ?? [])
      .find((c) => c.startsWith('bv_session='))
      ?.split(';')[0];
    expect(session).toBeDefined();
    const me = await fetch(`${base}/api/v1/m0/me`, { headers: { cookie: session ?? '' } });
    expect(me.status).toBe(200);
    expect(((await me.json()) as { roles: string[] }).roles).toContain('qa');

    // Modules D1 : OpenAPI servi en développement.
    const openapi = (await (await fetch(`${base}/api/v1/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    expect(Object.keys(openapi.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/m0/esign/challenges',
        '/api/v1/m0/esign/reauth/complete',
        '/api/v1/m0/tasks/today',
        '/api/v1/m0/deadlines',
        '/api/v1/m0/notifications',
        '/api/v1/m0/document-versions/{id}/content',
        '/api/v1/m0/holidays/changes',
      ]),
    );
    const today = await fetch(`${base}/api/v1/m0/tasks/today`, {
      headers: { cookie: session ?? '' },
    });
    expect(today.status).toBe(200);
  });
});
