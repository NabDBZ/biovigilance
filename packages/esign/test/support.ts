/**
 * Environnement de test de `@biovigil/esign` : base PostgreSQL jetable (`biovigil_m025_<hex>`,
 * migrations de `@biovigil/db`), piste d'audit réelle (`PostgresAuditService`, chiffrement réel),
 * bus à outbox réel (`PrismaEventBus`), autorisation réelle (`PrismaAuthzService`), émetteur OIDC
 * de développement réel (`DevOidcIssuer`, code + PKCE, JWKS). Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';
import type {
  EntityTypeDef,
  RegulatoryRole,
  RequestContext,
  RoleCode,
  SignatureChallenge,
  TxClient,
  UUID,
} from '@biovigil/contracts';
import { PostgresAuditService, StaticEntityTypeRegistry } from '@biovigil/audit';
import { PrismaEventBus } from '@biovigil/events';
import {
  PermissionCatalog,
  PrismaAuthzService,
  PrismaDesignationResolver,
  syncRoleCatalog,
} from '@biovigil/identity/authz';
import { DevOidcIssuer, OidcIdentityProvider, type DevLoginProfile } from '@biovigil/identity/oidc';
import {
  EnvelopeEncryption,
  EnvelopePiiJsonSealer,
  LocalKeyProvider,
  SqlDataKeyStore,
} from '@biovigil/security';
import { createInMemoryCore } from '@biovigil/testing';
import {
  ESIGN_DECLARATION,
  ESIGN_ENTITY_TYPES,
  EsignDeclarationService,
  InMemoryReauthPendingStore,
  OidcCodeExchanger,
  PrismaEsignService,
  ReauthCoordinator,
  SigningRuleRegistry,
} from '../src/index.js';

const run = promisify(execFile);

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
if (!hasDatabase && process.env.CI) {
  throw new Error('TEST_DATABASE_URL est obligatoire en CI pour les tests de @biovigil/esign.');
}

const DB_PKG = fileURLToPath(new URL('../node_modules/@biovigil/db/', import.meta.url));
const CLIENT = 'biovigil-esign-test';
const SECRET = 'secret-client-synthetique-esign';
export const REDIRECT = 'https://web.example.test/fr/esign/return';

async function admin(sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Types d'entités synthétiques supplémentaires. */
export const TEST_ENTITY_TYPES: EntityTypeDef[] = [
  ...ESIGN_ENTITY_TYPES,
  {
    module: 'm0',
    type: 'user',
    labelKey: 'entities.m0.user',
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_ACCESS_RECORDS',
    urlPath: (id) => `/admin/users/${id}`,
    searchable: false,
  },
];

/** Environnement complet. */
export interface EsignEnv {
  prisma: PrismaClient;
  url: string;
  issuer: DevOidcIssuer;
  esign: PrismaEsignService;
  declaration: EsignDeclarationService;
  reauth: ReauthCoordinator;
  audit: PostgresAuditService;
  rules: SigningRuleRegistry;
  orgId: string;
  now: () => Date;
  advance(ms: number): void;
  setNow(d: Date): void;
  close(): Promise<void>;
}

/** Utilisateur synthétique. */
export interface TestUser {
  id: UUID;
  sub: string;
  ctx: RequestContext;
}

export async function createEnv(label: string): Promise<EsignEnv> {
  const name = `biovigil_m025_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('nom de base invalide');
  await admin(`CREATE DATABASE "${name}"`);
  const url = new URL(TEST_DATABASE_URL ?? '');
  url.pathname = `/${name}`;
  await run(`${DB_PKG}node_modules/.bin/prisma`, ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  const prisma = new PrismaClient({ datasourceUrl: url.toString() });

  let current = new Date('2026-12-01T15:00:00.000Z');
  const now = () => current;
  const issuer = await new DevOidcIssuer({ clientId: CLIENT, clientSecret: SECRET, now }).start();
  const provider = new OidcIdentityProvider({
    name: 'dev-oidc',
    issuer: issuer.issuer,
    clientId: CLIENT,
    clientSecret: SECRET,
    now,
  });
  const catalog = new PermissionCatalog([
    { code: 'm1.case.sign', labelKey: 'x', defaultRoles: ['pv_head', 'medical_reviewer'] },
    { code: 'm6.submission.submit', labelKey: 'x', defaultRoles: ['regulatory_affairs'] },
  ]);
  await syncRoleCatalog(prisma, catalog);
  const authz = new PrismaAuthzService({ db: prisma, catalog, now });
  const core = createInMemoryCore();
  const keys = new LocalKeyProvider({ 'kek-test': new Uint8Array(randomBytes(32)) }, 'kek-test');
  const encryption = new EnvelopeEncryption({ keys, store: new SqlDataKeyStore(prisma) });
  const sealer = new EnvelopePiiJsonSealer(encryption);
  const audit = new PostgresAuditService({
    db: prisma,
    authz: core.authz,
    entityTypes: new StaticEntityTypeRegistry([
      ...TEST_ENTITY_TYPES,
      {
        module: 'm1',
        type: 'synthetic_case',
        labelKey: 'x',
        regulated: true,
        piiPaths: [],
        retentionClass: 'SYNTHETIC',
        urlPath: (id) => `/m1/${id}`,
        searchable: false,
      },
    ]),
    sealer,
  });
  const events = new PrismaEventBus({ prisma, manifests: [], now });
  const reauth = new ReauthCoordinator({
    provider,
    exchanger: new OidcCodeExchanger({
      issuer: issuer.issuer,
      clientId: CLIENT,
      clientSecret: SECRET,
    }),
    pending: new InMemoryReauthPendingStore(now),
    redirectUri: REDIRECT,
    now,
  });
  const rules = new SigningRuleRegistry();
  rules.registerSnapshotRule({
    entityModule: 'm1',
    entityType: 'synthetic_case',
    meaning: 'approved',
    permission: 'm1.case.sign',
    piiPaths: ['patient.initials'],
  });
  rules.registerSnapshotRule({
    entityModule: 'm1',
    entityType: 'synthetic_case',
    meaning: 'submitted',
    permission: 'm1.case.sign',
    designations: ['pv_head'],
  });
  rules.registerDocumentRule({
    meaning: 'submitted',
    permission: 'm6.submission.submit',
    statuses: ['signed'],
  });
  const esign = new PrismaEsignService({
    db: prisma,
    audit,
    events,
    authz,
    reauth,
    rules,
    sealer,
    designations: new PrismaDesignationResolver(prisma),
    now,
  });
  const declaration = new EsignDeclarationService({ db: prisma, audit, events, reauth, now });
  const org = await prisma.organization.create({
    data: {
      legalName: 'Organisation fictive (test)',
      address: { line1: '0, voie fictive', synthetic: true },
      countryCode: 'CA',
      provinceCode: 'QC',
      roles: ['biomed'],
    },
  });
  return {
    prisma,
    url: url.toString(),
    issuer,
    esign,
    declaration,
    reauth,
    audit,
    rules,
    orgId: org.id,
    now,
    advance: (ms) => (current = new Date(current.getTime() + ms)),
    setNow: (d) => (current = d),
    close: async () => {
      await issuer.stop();
      await prisma.$disconnect();
      await admin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}

/** Crée un utilisateur synthétique actif avec ses rôles (et sa déclaration, par défaut). */
export async function createUser(
  env: EsignEnv,
  roles: RoleCode[],
  opts: {
    declaration?: boolean;
    isServiceAccount?: boolean;
    designation?: RegulatoryRole;
    fullName?: string;
  } = {},
): Promise<TestUser> {
  const n = randomUUID().slice(0, 8);
  const sub = `synthetic-${n}`;
  const user = await env.prisma.user.create({
    data: {
      oidcIssuer: env.issuer.issuer,
      oidcSubject: sub,
      email: `utilisateur.${n}@example.test`,
      displayName: `Utilisateur fictif ${n}`,
      status: 'active',
      isServiceAccount: opts.isServiceAccount ?? false,
      ...(opts.declaration === false
        ? {}
        : {
            esignDeclarationVersion: ESIGN_DECLARATION.version,
            esignDeclarationAcceptedAt: new Date('2026-11-02T00:00:00Z'),
          }),
    },
  });
  for (const code of roles) {
    await env.prisma.userRoleAssignment.create({
      data: {
        userId: user.id,
        roleCode: code,
        validFrom: new Date('2026-11-01T00:00:00Z'),
        requestedBy: user.id,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
  }
  if (opts.designation || opts.fullName) {
    const person = await env.prisma.person.create({
      data: {
        userId: user.id,
        organizationId: env.orgId,
        fullName: opts.fullName ?? 'Personne fictive (test)',
        title: 'Titre fictif',
      },
    });
    if (opts.designation) {
      await env.prisma.personRegulatoryRole.create({
        data: { personId: person.id, role: opts.designation, validFrom: new Date('2026-01-01') },
      });
    }
  }
  return {
    id: user.id as UUID,
    sub,
    ctx: {
      actor: {
        kind: opts.isServiceAccount ? 'service' : 'user',
        id: user.id as UUID,
        sessionId: `sess-${n}`,
        roles: [...roles],
        permissions: new Set(),
      },
      locale: 'fr',
      correlationId: `corr-${n}`,
    },
  };
}

/** Crée une version de document gelée (hachage) à l'état demandé. */
export async function createVersion(
  env: EsignEnv,
  authorId: string,
  status: 'draft' | 'in_review' | 'approved' | 'signed' = 'in_review',
) {
  const n = randomBytes(4).toString('hex');
  const node = await env.prisma.classificationNode.create({
    data: {
      code: `TEST-${n}`,
      titleFr: 'Nœud fictif',
      titleEn: 'Synthetic node',
      defaultRetentionClass: 'DEFAULT_UNCLASSIFIED',
      defaultConfidentiality: 'internal',
    },
  });
  const doc = await env.prisma.document.create({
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
  const version = await env.prisma.documentVersion.create({
    data: {
      documentId: doc.id,
      version: '1.0',
      major: 1,
      minor: 0,
      status,
      contentFormat: 'tiptap_json',
      frozenContent: { type: 'doc', content: [] },
      hashSha256: randomBytes(32).toString('hex'),
      createdBy: authorId,
    },
  });
  return version.id as UUID;
}

/**
 * Parcours du navigateur : suit l'URL de réauthentification chez l'émetteur de développement avec
 * le profil demandé, puis termine la réauthentification et renvoie le jeton brut.
 */
export async function reauthenticate(
  env: EsignEnv,
  user: TestUser,
  url: string,
  profile: Partial<DevLoginProfile> = {},
): Promise<{ idToken: string; challengeId?: UUID }> {
  env.issuer.nextLogin({ sub: user.sub, ...profile });
  const back = await env.issuer.authorize(url);
  const done = await env.reauth.complete({
    userId: user.id,
    state: back.searchParams.get('state') ?? '',
    code: back.searchParams.get('code') ?? '',
  });
  return { idToken: done.idToken, ...(done.challengeId ? { challengeId: done.challengeId } : {}) };
}

/** Défi puis signature avec une réauthentification fraîche. */
export async function signWith(
  env: EsignEnv,
  user: TestUser,
  challenge: SignatureChallenge,
  profile: Partial<DevLoginProfile> = {},
  reason?: string,
  opts: { reasonRecordOnly?: boolean } = {},
) {
  const { idToken } = await reauthenticate(env, user, challenge.reauthUrl, profile);
  return env.esign.sign(user.ctx, {
    challengeId: challenge.challengeId,
    idToken,
    ...(reason ? { reason } : {}),
    ...(opts.reasonRecordOnly !== undefined ? { reasonRecordOnly: opts.reasonRecordOnly } : {}),
  });
}

/** Exécute dans une transaction Prisma. */
export function inTx<T>(env: EsignEnv, fn: (tx: TxClient) => Promise<T>): Promise<T> {
  return env.prisma.$transaction((tx) => fn(tx as unknown as TxClient), { timeout: 60_000 });
}
