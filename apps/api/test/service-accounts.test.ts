/**
 * Comptes de service (lot M0-15) dans la chaîne d'authentification de l'API : jeton
 * `client_credentials` vérifié par JWKS (émetteur et audience), permissions techniques lues en
 * base, refus d'un client inconnu et d'un jeton délégué, et jamais de signature (accès
 * « session »). Clé ES256 et jetons générés pour le test ; données synthétiques.
 */
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type CryptoKey } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

const ISSUER = 'https://login.example.test/biovigil-synthetic-services/v2.0';
const AUDIENCE = 'api://biovigil-test';
const CLIENT = 'synthetic-m6-gateway';

describe.skipIf(!hasDatabase)(
  'REQ-M0-013 REQ-M0-015 REQ-M0-016 : comptes de service (client_credentials)',
  () => {
    let env: PlatformTestEnv;
    let key: CryptoKey;
    let accountId: UUID;
    const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

    const token = (claims: Record<string, unknown> = {}, clientId = CLIENT) =>
      new SignJWT({ azp: clientId, ...claims })
        .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject(clientId)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(key);

    beforeAll(async () => {
      const pair = await generateKeyPair('ES256');
      key = pair.privateKey;
      const jwks = createLocalJWKSet({
        keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256' }],
      });
      env = await createPlatformTestEnv('svcacct', {
        app: { auth: { serviceAccounts: { issuer: ISSUER, audience: AUDIENCE, jwks } } },
      });
      const prisma = env.db.prisma;
      const user = await prisma.user.create({
        data: {
          oidcIssuer: ISSUER,
          oidcSubject: CLIENT,
          email: 'svc.m6_gateway@service.example.test',
          displayName: 'Compte de service fictif',
          status: 'active',
          isServiceAccount: true,
        },
      });
      await prisma.role.create({
        data: {
          code: 'svc_m6_gateway',
          labelKey: 'core.serviceAccounts.m6_gateway',
          privileged: false,
          // `core.system.info` n'est pas une permission technique : ignorée même si elle est en base.
          permissions: ['core.document.read', 'core.system.info'],
        },
      });
      await prisma.userRoleAssignment.create({
        data: {
          userId: user.id,
          roleCode: 'svc_m6_gateway',
          validFrom: new Date('2026-01-01T00:00:00Z'),
          requestedBy: user.id,
          approvedBy: '019acb00-0000-7000-8000-0000000fffff',
        },
      });
      accountId = user.id as UUID;
    }, 120_000);

    afterAll(async () => {
      await env?.close();
    });

    it('@REQ-M0-016 jeton valide : permission technique accordée, permission non technique ignorée ; client inconnu et jeton délégué refusés', async () => {
      const ok = await request(server())
        .get('/api/v1/m0/documents')
        .set('authorization', `Bearer ${await token()}`);
      expect(ok.status).toBe(200);
      const notTechnical = await request(server())
        .get('/api/v1/system/info')
        .set('authorization', `Bearer ${await token()}`);
      expect(notTechnical.status).toBe(403);
      const unknown = await request(server())
        .get('/api/v1/system/info')
        .set('authorization', `Bearer ${await token({}, 'synthetic-unknown')}`);
      expect(unknown.status).toBe(401);
      const delegated = await request(server())
        .get('/api/v1/system/info')
        .set('authorization', `Bearer ${await token({ scp: 'user.read' })}`);
      expect(delegated.status).toBe(401);
      const failures = await env.db.prisma.authEvent.findMany({ where: { type: 'login_failure' } });
      expect(failures.map((f) => (f.detail as { reason?: string }).reason).sort()).toEqual([
        'delegated_token',
        'unknown_client',
      ]);
    });

    it('@REQ-M0-016 un compte de service n’ouvre pas de session humaine (accès « session » refusé)', async () => {
      const res = await request(server())
        .get('/api/v1/m0/me')
        .set('authorization', `Bearer ${await token()}`);
      expect(res.status).toBe(403);
      expect(accountId).toBeDefined();
    });
  },
);
