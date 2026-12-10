/**
 * Comptes de service (lot M0-15) : permissions techniques, identifiants clients OIDC et rotation
 * des secrets (`@biovigil/config`), authentification par jeton `client_credentials`,
 * `onBehalfOf`, refus de toute signature. Données synthétiques.
 */
import type { IncomingMessage } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigError } from '@biovigil/config';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import {
  IDENTITY_ENTITY_TYPES,
  PermissionCatalog,
  PrismaAuthzService,
  syncRoleCatalog,
} from '../authz/index.js';
import { createUser } from '../authz/test-support/fixtures.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../authz/test-support/scratch-db.js';
import {
  ClientCredentialsTokenSource,
  ON_BEHALF_OF_HEADER,
  ServiceAccountAuthenticator,
  ServiceAccountService,
  ServiceTokenError,
  ServiceTokenVerifier,
  credentialsEnvPrefix,
  isTechnicalPermission,
  serviceAccountCredentialsFromEnv,
  technicalPermissionProblem,
} from './index.js';
import { TEST_AUDIENCE, TestTokenServer } from './test-support/token-server.js';

const SECRET_A = 'secret-synthetique-courant-0001';
const SECRET_B = 'secret-synthetique-suivant-0002';

const ctxOf = (id: string): RequestContext => ({
  actor: { kind: 'user', id: id as UUID, roles: [], permissions: new Set() },
  locale: 'fr',
  correlationId: `corr-${id.slice(-4)}`,
});

function request(headers: Record<string, string>): IncomingMessage {
  return { headers, socket: { remoteAddress: '127.0.0.1' } } as unknown as IncomingMessage;
}

describe('permissions techniques', () => {
  it('@REQ-M0-016 permissions de module non signantes et lectures de M0 seulement', () => {
    expect(isTechnicalPermission('m6.submission.mark_sent')).toBe(true);
    expect(isTechnicalPermission('m1.aggregate.read')).toBe(true);
    expect(isTechnicalPermission('core.document.read')).toBe(true);
    expect(technicalPermissionProblem('core.document.approve')).toBe('signing');
    expect(technicalPermissionProblem('m1.case.submit')).toBe('signing');
    expect(technicalPermissionProblem('m2.psur.sign_qhp')).toBe('signing');
    expect(technicalPermissionProblem('core.user.manage')).toBe('core_not_technical');
    expect(technicalPermissionProblem('core.pii.unmask')).toBe('core_not_technical');
    expect(technicalPermissionProblem('m4.loss.approve_threshold')).toBe('signing');
    expect(technicalPermissionProblem('m7.pii.unmask')).toBe('privileged_action');
    expect(technicalPermissionProblem('pas une permission')).toBe('invalid');
  });
});

describe('identifiants clients et rotation des secrets', () => {
  let server: TestTokenServer;
  beforeAll(async () => {
    server = await new TestTokenServer().start();
  });
  afterAll(async () => {
    await server?.stop();
  });

  const envFor = (secret: string, next?: string): Record<string, string> => ({
    [`${credentialsEnvPrefix('m6_gateway')}CLIENT_ID`]: 'client-m6-gateway',
    SVC_M6_GATEWAY_TOKEN_ENDPOINT: `${server.issuer}/token`,
    SVC_M6_GATEWAY_SCOPE: `${TEST_AUDIENCE}/.default`,
    SVC_M6_GATEWAY_CLIENT_SECRET: secret,
    ...(next ? { SVC_M6_GATEWAY_CLIENT_SECRET_NEXT: next } : {}),
    AUTRE_VARIABLE: 'ignorée',
  });

  it('lecture par @biovigil/config : variables manquantes nommées, jamais leurs valeurs', () => {
    expect(credentialsEnvPrefix('m6_gateway')).toBe('SVC_M6_GATEWAY_');
    const creds = serviceAccountCredentialsFromEnv('m6_gateway', envFor(SECRET_A, SECRET_B));
    expect(creds.secrets).toEqual([SECRET_A, SECRET_B]);
    const bad = { ...envFor('court'), SVC_M6_GATEWAY_TOKEN_ENDPOINT: 'http://idp.example.test/t' };
    let err: unknown;
    try {
      serviceAccountCredentialsFromEnv('m6_gateway', bad);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConfigError);
    expect((err as Error).message).toContain('SVC_M6_GATEWAY_CLIENT_SECRET');
    expect((err as Error).message).toContain('SVC_M6_GATEWAY_TOKEN_ENDPOINT');
    expect((err as Error).message).not.toContain('court');
    expect(() => credentialsEnvPrefix('Nom-Invalide')).toThrow();
  });

  it('rotation : secret suivant essayé puis retenu ; jeton en cache ; relecture du coffre', async () => {
    let now = new Date();
    let env = envFor(SECRET_A, SECRET_B);
    // L'IdP n'accepte plus que le secret suivant (le courant a été révoqué).
    server.clients.set('client-m6-gateway', new Set([SECRET_B]));
    const source = ClientCredentialsTokenSource.fromEnv('m6_gateway', {
      env: () => env,
      now: () => now,
    });
    const t1 = await source.token();
    expect(t1.split('.')).toHaveLength(3);
    expect(source.secretIndex).toBe(1);
    const calls = server.calls;
    expect(await source.token()).toBe(t1);
    expect(server.calls).toBe(calls);
    // Fin de rotation : le suivant devient le courant ; aucun redémarrage nécessaire.
    env = envFor(SECRET_B);
    now = new Date(now.getTime() + 300_000);
    await source.token();
    expect(source.secretIndex).toBe(0);
    // Aucun secret valide : erreur codée, sans valeur.
    server.clients.set('client-m6-gateway', new Set(['autre-secret-inconnu-000']));
    source.invalidate();
    const err = await source.token().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ServiceTokenError);
    expect((err as Error).message).toBe('service-token:invalid_client');
    expect((err as Error).message).not.toContain(SECRET_B);
  });
});

describe.skipIf(!hasDatabase)('comptes de service (PostgreSQL)', () => {
  let db: ScratchDb;
  let core: InMemoryCore;
  let server: TestTokenServer;
  let authz: PrismaAuthzService;
  let accounts: ServiceAccountService;
  let auth: ServiceAccountAuthenticator;
  let admin: string;
  let human: string;
  const catalog = new PermissionCatalog([
    { code: 'm6.submission.mark_sent', labelKey: 'x', defaultRoles: [] },
    { code: 'm1.aggregate.read', labelKey: 'x', defaultRoles: [] },
  ]);

  beforeAll(async () => {
    db = await createScratchDb('svc');
    await syncRoleCatalog(db.prisma, catalog);
    server = await new TestTokenServer().start();
    core = createInMemoryCore();
    for (const t of IDENTITY_ENTITY_TYPES) core.entityTypes.register(t);
    authz = new PrismaAuthzService({ db: db.prisma, catalog });
    accounts = new ServiceAccountService({
      db: db.prisma,
      authz,
      audit: core.audit,
      events: core.events,
      catalog,
    });
    auth = new ServiceAccountAuthenticator({
      verifier: new ServiceTokenVerifier({ issuer: server.issuer, audience: TEST_AUDIENCE }),
      accounts,
      db: db.prisma,
      issuer: server.issuer,
    });
    admin = await createUser(db.prisma, { roles: ['admin_system'] });
    human = await createUser(db.prisma, { roles: ['pv_specialist'] });
  });

  afterAll(async () => {
    await server?.stop();
    await db?.drop();
  });

  it('@REQ-M0-011 création par l’admin système, auditée et publiée ; refus des permissions non techniques', async () => {
    await expect(
      accounts.provision(ctxOf(human), {
        name: 'm6_refused',
        clientId: 'client-refused',
        issuer: server.issuer,
        permissions: ['m6.submission.mark_sent'],
        reason: 'Essai',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      accounts.provision(ctxOf(admin), {
        name: 'm6_signer',
        clientId: 'client-signer',
        issuer: server.issuer,
        permissions: ['core.document.approve'],
        reason: 'Essai',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      accounts.provision(ctxOf(admin), {
        name: 'm6_noreason',
        clientId: 'client-noreason',
        issuer: server.issuer,
        permissions: [],
        reason: ' ',
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    const view = await accounts.provision(ctxOf(admin), {
      name: 'm6_gateway',
      clientId: 'client-m6-gateway',
      issuer: server.issuer,
      permissions: ['m6.submission.mark_sent'],
      reason: 'Passerelle de transmission M6 (synthétique)',
    });
    expect(view).toMatchObject({
      name: 'm6_gateway',
      clientId: 'client-m6-gateway',
      status: 'active',
      permissions: ['m6.submission.mark_sent'],
    });
    const created = core.audit.all().filter((e) => e.entityId === view.id);
    expect(created.map((e) => e.action)).toEqual(['create']);
    expect(core.events.published().at(-1)).toMatchObject({
      name: 'core.user.provisioned',
      payload: { userId: view.id, isServiceAccount: true },
    });
    await expect(
      accounts.provision(ctxOf(admin), {
        name: 'm6_gateway',
        clientId: 'client-autre',
        issuer: server.issuer,
        permissions: [],
        reason: 'Doublon',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    // Rapport des accès (REQ-M0-012) : le compte de service y figure avec son rôle technique.
    const rows = await authz.listAuthorizedUsers();
    expect(rows.find((r) => r.userId === view.id)?.roles.map((r) => r.code)).toEqual([
      'svc_m6_gateway',
    ]);
    const updated = await accounts.setPermissions(
      ctxOf(admin),
      view.id,
      ['m6.submission.mark_sent', 'm1.aggregate.read'],
      'Lecture agrégée M1 (synthétique)',
    );
    expect(updated.permissions).toEqual(['m1.aggregate.read', 'm6.submission.mark_sent']);
  });

  it('authentification par jeton client_credentials ; onBehalfOf ; refus des jetons délégués', async () => {
    server.clients.set('client-m6-gateway', new Set([SECRET_A]));
    const source = new ClientCredentialsTokenSource({
      reload: () => ({
        clientId: 'client-m6-gateway',
        tokenEndpoint: `${server.issuer}/token`,
        scope: `${TEST_AUDIENCE}/.default`,
        secrets: [SECRET_A],
      }),
    });
    const token = await source.token();
    const ok = await auth.authenticate(request({ authorization: `Bearer ${token}` }));
    expect(ok.actor).toMatchObject({ kind: 'service', roles: ['svc_m6_gateway'] });
    expect([...(ok.actor?.permissions ?? [])].sort()).toEqual([
      'm1.aggregate.read',
      'm6.submission.mark_sent',
    ]);
    const ctx = { actor: ok.actor!, locale: 'fr' as const, correlationId: 'svc' };
    expect(await authz.can(ctx, 'm6.submission.mark_sent')).toBe(true);
    expect(await authz.can(ctx, 'core.user.manage')).toBe(false);

    const obo = await auth.authenticate(
      request({ authorization: `Bearer ${token}`, [ON_BEHALF_OF_HEADER]: human }),
    );
    expect(obo.actor?.onBehalfOf).toBe(human);

    const svcUser = await db.prisma.user.findFirstOrThrow({
      where: { oidcSubject: 'client-m6-gateway' },
    });
    const refusedObo = await auth.authenticate(
      request({ authorization: `Bearer ${token}`, [ON_BEHALF_OF_HEADER]: svcUser.id }),
    );
    expect(refusedObo.actor).toBeUndefined();

    const delegated = await server.mint({ azp: 'client-m6-gateway', scp: 'user.read' });
    expect(
      (await auth.authenticate(request({ authorization: `Bearer ${delegated}` }))).actor,
    ).toBeUndefined();
    const wrongAud = await server.mint({ azp: 'client-m6-gateway' }, { audience: 'api://autre' });
    expect(
      (await auth.authenticate(request({ authorization: `Bearer ${wrongAud}` }))).actor,
    ).toBeUndefined();
    const unknown = await server.mint({ azp: 'client-inconnu' });
    expect(
      (await auth.authenticate(request({ authorization: `Bearer ${unknown}` }))).actor,
    ).toBeUndefined();
    const failures = await db.prisma.authEvent.findMany({
      where: { type: 'login_failure' },
      orderBy: { id: 'asc' },
    });
    expect(failures.map((f) => (f.detail as { reason: string }).reason)).toEqual(
      expect.arrayContaining(['on_behalf_of_invalid', 'delegated_token', 'token_invalid']),
    );
    expect(JSON.stringify(failures.map((f) => ({ ...f, id: String(f.id) })))).not.toContain(
      'client-inconnu',
    );
    // Sans jeton Bearer JWT : requête anonyme (l'authentificateur suivant de la chaîne décide).
    expect(await auth.authenticate(request({}))).toEqual({});
  });

  it('@REQ-M0-016 un compte de service ne peut jamais signer `approved`', async () => {
    const svc = await db.prisma.user.findFirstOrThrow({
      where: { oidcSubject: 'client-m6-gateway' },
    });
    // Même si une permission de signature est ajoutée directement en base, elle est ignorée…
    await db.prisma.role.update({
      where: { code: 'svc_m6_gateway' },
      data: { permissions: { push: 'core.document.approve' } },
    });
    const actor = await accounts.resolveActor({
      issuer: server.issuer,
      clientId: 'client-m6-gateway',
    });
    expect(actor?.permissions.has('core.document.approve')).toBe(false);
    // … et l'autorisation la refuse à tout acteur de service qui la porterait.
    const forged: RequestContext = {
      actor: {
        kind: 'service',
        id: svc.id as UUID,
        roles: [],
        permissions: new Set(['core.document.approve', 'core.document.review']),
      },
      locale: 'fr',
      correlationId: 'forge',
    };
    expect(await authz.can(forged, 'core.document.approve')).toBe(false);
    expect(await authz.can(forged, 'core.document.review')).toBe(false);
  });

  it('désactivation : irréversible, attributions révoquées, jeton refusé', async () => {
    const view = await accounts.provision(ctxOf(admin), {
      name: 'm8_stats',
      clientId: 'client-m8-stats',
      issuer: server.issuer,
      permissions: ['m1.aggregate.read'],
      reason: 'Statistiques (synthétique)',
    });
    const off = await accounts.deactivate(ctxOf(admin), view.id, 'Fin du service (synthétique)');
    expect(off).toMatchObject({ status: 'deactivated', permissions: [] });
    expect(core.events.published().at(-1)).toMatchObject({ name: 'core.user.deactivated' });
    const token = await server.mint({ azp: 'client-m8-stats' });
    expect(
      (await auth.authenticate(request({ authorization: `Bearer ${token}` }))).actor,
    ).toBeUndefined();
    await expect(
      accounts.setPermissions(ctxOf(admin), view.id, [], 'Après désactivation'),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});
