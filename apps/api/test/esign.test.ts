/**
 * Signatures électroniques par l'API (lot M0-25) : session OIDC réelle (émetteur de
 * développement), déclaration après réauthentification (`POST /me/esign-declaration`), défi,
 * retour de l'IdP, signature, vérification ; refus d'un instantané fourni par le navigateur et d'un
 * jeton trop ancien. Données synthétiques.
 */
import { randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signatureChallengeSchema, signatureViewSchema } from '@biovigil/contracts';
import {
  ESIGN_DECLARATION,
  ESIGN_ENTITY_TYPES,
  InMemoryReauthPendingStore,
  OidcCodeExchanger,
  ReauthCoordinator,
} from '@biovigil/esign';
import { IDENTITY_ENTITY_TYPES, syncRoleCatalog } from '@biovigil/identity/authz';
import { DevOidcIssuer, OidcIdentityProvider, type DevLoginProfile } from '@biovigil/identity/oidc';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { createApiApplication } from '../src/app.module.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { EsignApiModule } from '../src/m0-core/esign/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';

const WEB = 'https://web.example.test';
const CLIENT = 'biovigil-api-esign-test';
const SECRET = 'secret-client-synthetique-0002';
const SUB = 'synthetic-approver';

describe.skipIf(!hasDatabase)('REQ-M0-026 REQ-M0-032 : signature électronique par l’API', () => {
  let db: ScratchDb;
  let core: InMemoryCore;
  let issuer: DevOidcIssuer;
  let app: NestFastifyApplication;
  let session = '';
  let authorId = '';
  let now = new Date('2026-12-01T15:00:00.000Z');
  const clock = () => now;

  async function createUser(sub: string, role: string) {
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
        roleCode: role,
        validFrom: new Date('2026-11-01T00:00:00Z'),
        requestedBy: u.id,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
    return u.id;
  }

  async function createVersion() {
    const n = randomBytes(4).toString('hex');
    const node = await db.prisma.classificationNode.create({
      data: {
        code: `TEST-${n}`,
        titleFr: 'Nœud fictif',
        titleEn: 'Synthetic node',
        defaultRetentionClass: 'DEFAULT_UNCLASSIFIED',
        defaultConfidentiality: 'internal',
      },
    });
    const doc = await db.prisma.document.create({
      data: {
        number: `BIO-DOC-2026-${n}`,
        type: 'sop',
        title: 'PNF synthétique',
        module: 'm0',
        language: 'fr',
        confidentiality: 'internal',
        classificationNodeId: node.id,
        retentionClassCode: 'DEFAULT_UNCLASSIFIED',
        ownerUserId: authorId,
        createdBy: authorId,
      },
    });
    const v = await db.prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        version: '1.0',
        major: 1,
        minor: 0,
        status: 'in_review',
        contentFormat: 'tiptap_json',
        hashSha256: randomBytes(32).toString('hex'),
        createdBy: authorId,
      },
    });
    return v.id;
  }

  const post = (url: string, payload: unknown) =>
    app.inject({
      method: 'POST',
      url,
      headers: { cookie: `bv_session=${session}`, 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });

  /** Parcours du navigateur chez l'IdP puis retour (`POST /esign/reauth/complete`). */
  async function reauth(url: string, profile: Partial<DevLoginProfile> = {}) {
    issuer.nextLogin({ sub: SUB, ...profile });
    const back = await issuer.authorize(url);
    return post('/api/v1/m0/esign/reauth/complete', {
      state: back.searchParams.get('state'),
      code: back.searchParams.get('code'),
    });
  }

  beforeAll(async () => {
    db = await createScratchDb('esign');
    await syncRoleCatalog(db.prisma, new ManifestRegistry());
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      now: clock,
    }).start();
    core = createInMemoryCore();
    for (const t of [...IDENTITY_ENTITY_TYPES, ...ESIGN_ENTITY_TYPES]) {
      if (!core.entityTypes.get(t.module, t.type)) core.entityTypes.register(t);
    }
    authorId = await createUser('synthetic-author', 'pv_specialist');
    await createUser(SUB, 'qa');
    const provider = new OidcIdentityProvider({
      name: 'dev-oidc',
      issuer: issuer.issuer,
      clientId: CLIENT,
      clientSecret: SECRET,
      now: clock,
    });
    const reauthCoordinator = new ReauthCoordinator({
      provider,
      exchanger: new OidcCodeExchanger({
        issuer: issuer.issuer,
        clientId: CLIENT,
        clientSecret: SECRET,
      }),
      pending: new InMemoryReauthPendingStore(clock),
      redirectUri: `${WEB}/fr/esign/return`,
      now: clock,
    });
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
      auth: { identityProvider: provider },
      imports: [EsignApiModule.forRoot({ db: db.prisma, reauth: reauthCoordinator, now: clock })],
    });
    // Connexion OIDC (session).
    const start = await app.inject({ method: 'GET', url: '/api/v1/m0/auth/login' });
    const stateCookie = String(start.headers['set-cookie'] ?? '')
      .split(';')[0]
      ?.replace('bv_oidc_state=', '');
    issuer.nextLogin({ sub: SUB });
    const back = await issuer.authorize(String(start.headers.location));
    const cb = await app.inject({
      method: 'GET',
      url: `/api/v1/m0/auth/callback${back.search}`,
      headers: { cookie: `bv_oidc_state=${stateCookie ?? ''}` },
    });
    const set = cb.headers['set-cookie'];
    const list = Array.isArray(set) ? set : set ? [set] : [];
    session =
      list
        .find((c) => c.startsWith('bv_session='))
        ?.slice('bv_session='.length)
        .split(';')[0] ?? '';
    expect(session).not.toBe('');
  });

  afterAll(async () => {
    await app?.close();
    await issuer?.stop();
    await db?.drop();
  });

  it('@REQ-M0-026 sans déclaration : défi refusé ; déclaration acceptée après réauthentification', async () => {
    const v = await createVersion();
    const refused = await post('/api/v1/m0/esign/challenges', {
      target: { kind: 'document_version', documentVersionId: v },
      meaning: 'approved',
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.i18nKey).toBe('esign.errors.declaration_required');

    const text = await app.inject({
      method: 'GET',
      url: '/api/v1/m0/esign/declaration',
      headers: { cookie: `bv_session=${session}` },
    });
    expect(text.json()).toMatchObject({ declarationVersion: ESIGN_DECLARATION.version });

    const noReauth = await post('/api/v1/m0/me/esign-declaration', {
      declarationVersion: ESIGN_DECLARATION.version,
    });
    expect(noReauth.statusCode).toBe(401);

    const begin = await post('/api/v1/m0/esign/declaration/reauth', {});
    expect(begin.statusCode).toBe(201);
    const confirmed = await reauth(begin.json().reauthUrl);
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().purpose).toBe('declaration');
    const accepted = await post('/api/v1/m0/me/esign-declaration', {
      declarationVersion: ESIGN_DECLARATION.version,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ acceptedAt: now.toISOString() });
    expect(core.events.published().map((e) => e.name)).toContain(
      'core.user.esign_declaration_accepted',
    );
  });

  it('@REQ-M0-027 @REQ-M0-031 @REQ-M0-032 défi, réauthentification fraîche, signature, vérification', async () => {
    const v = await createVersion();
    const res = await post('/api/v1/m0/esign/challenges', {
      target: { kind: 'document_version', documentVersionId: v },
      meaning: 'approved',
    });
    expect(res.statusCode).toBe(201);
    const challenge = signatureChallengeSchema.parse(res.json());
    const back = await reauth(challenge.reauthUrl);
    expect(back.statusCode).toBe(200);
    const { idToken, challengeId } = back.json() as { idToken: string; challengeId: string };
    expect(challengeId).toBe(challenge.challengeId);
    const signed = await post('/api/v1/m0/esign/signatures', { challengeId, idToken });
    expect(signed.statusCode).toBe(201);
    const view = signatureViewSchema.parse(signed.json());
    expect(view).toMatchObject({ meaning: 'approved', signedHash: challenge.targetHash });
    expect(core.events.published().map((e) => e.name)).toContain('core.signature.applied');
    const verify = await app.inject({
      method: 'GET',
      url: `/api/v1/m0/esign/signatures/${view.id}/verify`,
      headers: { cookie: `bv_session=${session}` },
    });
    expect(verify.statusCode).toBe(200);
    expect(verify.json()).toMatchObject({ hashMatches: true });
    // Rejeu : refusé.
    const replay = await post('/api/v1/m0/esign/signatures', { challengeId, idToken });
    expect(replay.statusCode).toBe(409);
  });

  it('@REQ-M0-032 jeton de 121 s : 401 REAUTH_FAILED ; instantané fourni par le navigateur : 403', async () => {
    const v = await createVersion();
    const res = await post('/api/v1/m0/esign/challenges', {
      target: { kind: 'document_version', documentVersionId: v },
      meaning: 'approved',
    });
    const challenge = signatureChallengeSchema.parse(res.json());
    const back = await reauth(challenge.reauthUrl, { authTimeOffsetSeconds: -121 });
    const { idToken } = back.json() as { idToken: string };
    const signed = await post('/api/v1/m0/esign/signatures', {
      challengeId: challenge.challengeId,
      idToken,
    });
    expect(signed.statusCode).toBe(401);
    expect(signed.json().error).toMatchObject({
      code: 'REAUTH_FAILED',
      details: { reason: 'auth_too_old' },
    });
    const snapshot = await post('/api/v1/m0/esign/challenges', {
      target: {
        kind: 'entity_snapshot',
        entity: { module: 'm1', type: 'icsr_case', id: v },
        snapshot: { status: 'ready' },
      },
      meaning: 'approved',
    });
    expect(snapshot.statusCode).toBe(403);
    expect(snapshot.json().error.i18nKey).toBe('esign.errors.snapshot_from_client');
    now = new Date(now.getTime() + 1_000);
  });

  it('sans session : 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/m0/esign/challenges',
      headers: { 'content-type': 'application/json' },
      payload: '{}',
    });
    expect(res.statusCode).toBe(401);
  });
});
