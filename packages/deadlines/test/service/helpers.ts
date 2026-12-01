/**
 * Outils des tests d'intégration du service d'échéances : base PostgreSQL jetable
 * (`biovigil_m045_<suffixe>`) migrée avec `packages/db`, bus `PrismaEventBus` réel (outbox),
 * audit simulé (doublure locale `test/support/recording-audit.ts`, pour éviter le cycle avec `@biovigil/testing`), utilisateurs et rôles
 * synthétiques. Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { PrismaClient } from '@prisma/client';
import {
  m1,
  m4,
  m6,
  type Actor,
  type BiovigilModuleManifest,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { PrismaEventBus } from '@biovigil/events';
import { RecordingAuditService } from '../support/recording-audit.js';
import {
  DeadlineRuleRegistry,
  FakeClock,
  PrismaDeadlineService,
  type DeadlineAlertDispatcher,
} from '../../src/index.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
export const hasRedis = Boolean(REDIS_URL);
if ((!hasDatabase || !hasRedis) && process.env.CI) {
  throw new Error(
    'TEST_DATABASE_URL et REDIS_URL sont obligatoires en CI pour @biovigil/deadlines.',
  );
}

async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export interface ScratchDb {
  url: string;
  drop: () => Promise<void>;
}

/** Crée une base jetable et y applique les migrations de `packages/db`. */
export async function createMigratedDb(label: string): Promise<ScratchDb> {
  const name = `biovigil_m045_${label}_${randomBytes(4).toString('hex')}`;
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Nom de base invalide');
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  return {
    url: url.toString(),
    drop: () =>
      admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)).then(() => undefined),
  };
}

/** Manifestes réels utilisés par les tests (règles M1, M4, M6). */
export const MANIFESTS: readonly BiovigilModuleManifest[] = [
  m1.M1_MANIFEST,
  m4.m4Manifest,
  m6.M6_CONTRACT_MANIFEST,
];

export const IDS = {
  owner: '0190b000-0000-7000-8000-0000000000a1' as UUID,
  pvHead: '0190b000-0000-7000-8000-0000000000a2' as UUID,
  qa: '0190b000-0000-7000-8000-0000000000a3' as UUID,
  executive: '0190b000-0000-7000-8000-0000000000a4' as UUID,
  inactivePvHead: '0190b000-0000-7000-8000-0000000000a5' as UUID,
};

/** Contexte d'un acteur synthétique (permissions explicites). */
export function context(
  id: UUID = IDS.owner,
  permissions: string[] = ['core.deadline.read'],
  roles: string[] = ['pv_specialist'],
): RequestContext {
  const actor: Actor = { kind: 'user', id, roles, permissions: new Set(permissions) };
  return { actor, locale: 'fr', correlationId: `test-${randomBytes(4).toString('hex')}` };
}

/** Insère les utilisateurs et rôles synthétiques (`pv_head`, `qa`). */
export async function seedPeople(prisma: PrismaClient): Promise<void> {
  const people: [UUID, string, 'active' | 'deactivated'][] = [
    [IDS.owner, 'owner', 'active'],
    [IDS.pvHead, 'pvhead', 'active'],
    [IDS.qa, 'qa', 'active'],
    [IDS.executive, 'exec', 'active'],
    [IDS.inactivePvHead, 'oldpvhead', 'deactivated'],
  ];
  for (const [id, handle, status] of people) {
    await prisma.user.create({
      data: {
        id,
        oidcIssuer: 'https://idp.exemple.test',
        oidcSubject: `sub-${handle}`,
        email: `${handle}@exemple.test`,
        displayName: `Utilisateur ${handle}`,
        status,
      },
    });
  }
  for (const code of ['pv_head', 'qa']) {
    await prisma.role.create({
      data: { code, labelKey: `core.roles.${code}`, privileged: false, permissions: [] },
    });
  }
  const assign = (userId: UUID, roleCode: string) =>
    prisma.userRoleAssignment.create({
      data: {
        userId,
        roleCode,
        requestedBy: IDS.executive,
        validFrom: new Date('2020-01-01T00:00:00Z'),
      },
    });
  await assign(IDS.pvHead, 'pv_head');
  await assign(IDS.inactivePvHead, 'pv_head');
  await assign(IDS.qa, 'qa');
}

/** Insère une signature synthétique. */
export async function seedSignature(
  prisma: PrismaClient,
  signerUserId: UUID,
  meaning: 'approved' | 'reviewed' = 'approved',
): Promise<UUID> {
  const row = await prisma.signature.create({
    data: {
      targetKind: 'entity_snapshot',
      snapshotId: randomUUID(),
      signerUserId,
      signerPrintedName: 'Signataire synthétique',
      meaning,
      meaningStatementFr: 'J’approuve',
      meaningStatementEn: 'I approve',
      authMethod: 'oidc_reauth_mfa',
      authTime: new Date('2027-01-01T13:00:00Z'),
      signedHash: 'a'.repeat(64),
      auditEventId: randomUUID(),
    },
  });
  return row.id as UUID;
}

/** Environnement de test assemblé. */
export interface Env {
  prisma: PrismaClient;
  clock: FakeClock;
  /** Audit de test (doublure locale ; `core.audit` et `core.ctx` comme avant). */
  core: { audit: RecordingAuditService; ctx: RecordingAuditService['ctx'] };
  bus: PrismaEventBus;
  rules: DeadlineRuleRegistry;
  service: PrismaDeadlineService;
  inTx<T>(
    ctx: RequestContext,
    fn: (ctx: RequestContext & { tx: TxClient }) => Promise<T>,
  ): Promise<T>;
  outbox(name?: string): Promise<{ name: string; payload: unknown }[]>;
}

/** Assemble le service sur une base migrée. */
export function createEnv(url: string, clock = new FakeClock('2027-03-01T15:00:00Z')): Env {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const audit = new RecordingAuditService();
  const core = { audit, ctx: audit.ctx };
  const bus = new PrismaEventBus({ prisma, manifests: MANIFESTS, now: () => clock.now() });
  const rules = new DeadlineRuleRegistry(MANIFESTS);
  const service = new PrismaDeadlineService({ prisma, rules, bus, audit: core.audit, clock });
  return {
    prisma,
    clock,
    core,
    bus,
    rules,
    service,
    inTx: (ctx, fn) =>
      prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }), {
        timeout: 20_000,
      }),
    outbox: async (name) =>
      (
        await prisma.eventOutbox.findMany({
          where: name ? { name } : {},
          orderBy: { occurredAt: 'asc' },
        })
      ).map((r) => ({ name: r.name, payload: r.payload })),
  };
}

/** Attend une erreur et retourne son code et sa clé i18n. */
export async function rejection(p: Promise<unknown>): Promise<{ code: string; key: string }> {
  try {
    await p;
  } catch (error) {
    const e = error as { code?: string; i18nKey?: string };
    return { code: e.code ?? 'NO_CODE', key: e.i18nKey ?? '' };
  }
  throw new Error('rejet attendu');
}

/** Répartiteur qui enregistre les alertes (et résout les destinataires). */
export function recordingDispatcher(
  inner: DeadlineAlertDispatcher,
): DeadlineAlertDispatcher & { alerts: Parameters<DeadlineAlertDispatcher['dispatch']>[1][] } {
  const alerts: Parameters<DeadlineAlertDispatcher['dispatch']>[1][] = [];
  return {
    alerts,
    async dispatch(ctx, alert) {
      alerts.push(alert);
      return inner.dispatch(ctx, alert);
    },
  };
}
