/**
 * Intégration des services transverses réels dans l'API : piste d'audit PostgreSQL chaînée
 * (`AuditApiModule`), bus à outbox, stockage local WORM (`FilesModule` sous Fastify), écritures
 * de rôles et provisionnement au premier login activés par l'audit réel.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api, type UUID } from '@biovigil/contracts';
import { DevOidcIssuer, OidcIdentityProvider } from '@biovigil/identity/oidc';
import { sha256Hex } from '@biovigil/documents/storage';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

const CLIENT = 'biovigil-api-test';
const SECRET = 'secret-client-synthetique-0001';

describe.skipIf(!hasDatabase)('services de plateforme réels dans l’API', () => {
  let env: PlatformTestEnv;
  let issuer: DevOidcIssuer;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    issuer = await new DevOidcIssuer({ clientId: CLIENT, clientSecret: SECRET }).start();
    env = await createPlatformTestEnv('platform', {
      app: {
        auth: {
          identityProvider: new OidcIdentityProvider({
            name: 'dev-oidc',
            issuer: issuer.issuer,
            clientId: CLIENT,
            clientSecret: SECRET,
          }),
        },
      },
    });
    ids.admin = await env.user('admin_system');
    ids.qa = await env.user('qa');
    ids.target = await env.user();
  });

  afterAll(async () => {
    await env?.close();
    await issuer?.stop();
  });

  it('REQ-M0-011 REQ-M0-018 REQ-M0-022 : une écriture de rôle est auditée dans la chaîne PostgreSQL et lisible par l’API', async () => {
    const created = await request(server())
      .post('/api/v1/m0/role-assignments')
      .set(env.as(ids.admin!))
      .send({ userId: ids.target, roleCode: 'qa', reason: 'Arrivée (synthétique)' });
    expect(created.status).toBe(201);
    const view = m0Api.roleAssignmentViewSchema.parse(created.body);

    const rows = await env.db.prisma.auditEvent.findMany({ orderBy: { seq: 'asc' } });
    expect(rows.map((r) => [r.action, r.entityType])).toContainEqual([
      'create',
      'user_role_assignment',
    ]);
    const outbox = await env.db.prisma.eventOutbox.findMany();
    expect(outbox.length).toBeGreaterThan(0);

    const history = await request(server())
      .get(`/api/v1/m0/audit-events/entity/m0/user_role_assignment/${view.id}`)
      .set(env.as(ids.qa!));
    expect(history.status).toBe(200);
    expect((history.body as { action: string }[]).map((e) => e.action)).toEqual(['create']);

    const anonymous = await request(server()).get('/api/v1/m0/audit-events');
    expect(anonymous.status).toBe(401);

    const verify = await request(server())
      .post('/api/v1/m0/audit-chain/verify')
      .set(env.as(ids.qa!))
      .send({});
    expect(verify.status).toBe(200);
    expect(verify.body).toMatchObject({ ok: true });
  });

  it('REQ-M0-009 REQ-M0-018 : provisionnement au premier login avec l’audit réel (PII chiffrées)', async () => {
    const start = await env.app.inject({ method: 'GET', url: '/api/v1/m0/auth/login' });
    expect(start.statusCode).toBe(302);
    const setCookie = start.headers['set-cookie'];
    const list = Array.isArray(setCookie) ? setCookie : [String(setCookie)];
    const state = list.find((c) => c.startsWith('bv_oidc_state='))?.split(';')[0] ?? '';
    issuer.nextLogin({
      sub: 'synthetic-first-login',
      email: 'premier.login@example.test',
      name: 'Premier login fictif',
    });
    const back = await issuer.authorize(String(start.headers.location));
    const res = await env.app.inject({
      method: 'GET',
      url: `/api/v1/m0/auth/callback${back.search}`,
      headers: { cookie: state },
    });
    expect(res.statusCode).toBe(302);
    const user = await env.db.prisma.user.findFirstOrThrow({
      where: { oidcSubject: 'synthetic-first-login' },
    });
    expect(user.status).toBe('pending_activation');
    const events = await env.db.prisma.auditEvent.findMany({ where: { entityId: user.id } });
    expect(events.map((e) => e.action)).toEqual(['create']);
    expect(JSON.stringify(events[0]?.after)).not.toContain('premier.login@example.test');
  });

  it('REQ-M0-022 REQ-M0-040 : téléversement multipart sous Fastify, URL signée auditée, lecture WORM locale', async () => {
    const content = Buffer.from('contenu synthétique téléversé par l’API');
    const up = await request(server())
      .post('/api/v1/m0/files')
      .set(env.as(ids.qa!))
      .attach('file', content, { filename: 'synthetique.txt', contentType: 'text/plain' });
    expect(up.status).toBe(201);
    expect(up.body).toEqual({ fileId: expect.any(String), sha256: sha256Hex(content) });

    const noSession = await request(server())
      .post('/api/v1/m0/files')
      .attach('file', content, 'x.txt');
    expect(noSession.status).toBe(401);
    const noFile = await request(server()).post('/api/v1/m0/files').set(env.as(ids.qa!));
    expect(noFile.status).toBe(400);

    const url = await request(server())
      .get(`/api/v1/m0/files/${up.body.fileId as string}/download-url`)
      .set(env.as(ids.qa!));
    expect(url.status).toBe(200);
    const signed = new URL(url.body.url as string);
    const dl = await request(server())
      .get(`${signed.pathname}${signed.search}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dl.status).toBe(200);
    expect(dl.headers['x-content-sha256']).toBe(sha256Hex(content));
    expect(Buffer.compare(dl.body as Buffer, content)).toBe(0);
    const exports = await env.db.prisma.auditEvent.findMany({
      where: { entityType: 'stored_file', action: 'export' },
    });
    expect(exports).toHaveLength(1);

    const forged = await request(server()).get(
      `${signed.pathname}${signed.search.replace(/sig=[0-9a-f]+/, `sig=${'0'.repeat(64)}`)}`,
    );
    expect(forged.status).toBe(403);
  });
});
