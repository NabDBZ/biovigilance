/**
 * Environnement de test du service d'audit complet : base PostgreSQL jetable, chiffrement réel,
 * et simulacres de `@biovigil/testing` pour l'autorisation, le bus d'événements et le stockage
 * objet WORM (l'adaptateur réel du stockage est livré par M0-18).
 */
import { PrismaClient } from '@prisma/client';
import type { BiovigilModuleManifest, TxClient } from '@biovigil/contracts';
import { createInMemoryCore } from '@biovigil/testing';
import { auditSystemContext } from '../src/anchor/jobs.js';
import { StaticEntityTypeRegistry } from '../src/record/entity-types.js';
import { PostgresAuditService } from '../src/service.js';
import { createScratchDb, type ScratchDb } from './db.js';
import { securityFor, TEST_ENTITY_TYPES } from './helpers.js';

/** Manifeste synthétique (permissions et types d'entités connus de l'autorisation simulée). */
export const syntheticManifest: BiovigilModuleManifest = {
  module: 'm1',
  contractsVersion: '^0.1.0',
  permissions: [],
  entityTypes: TEST_ENTITY_TYPES.filter((t) => t.module === 'm1'),
  deadlineRules: [],
  events: [],
};

export interface AuditEnv {
  db: ScratchDb;
  prisma: PrismaClient;
  core: ReturnType<typeof createInMemoryCore>;
  service: PostgresAuditService;
  security: ReturnType<typeof securityFor>;
  close: () => Promise<void>;
}

export async function auditEnv(label: string, pool = 4): Promise<AuditEnv> {
  const db = await createScratchDb(label);
  const url = new URL(db.url);
  url.searchParams.set('connection_limit', String(pool));
  const prisma = new PrismaClient({ datasourceUrl: url.toString() });
  const core = createInMemoryCore({ manifests: [syntheticManifest] });
  const security = securityFor(prisma);
  const service = new PostgresAuditService({
    db: prisma,
    authz: core.authz,
    entityTypes: new StaticEntityTypeRegistry(TEST_ENTITY_TYPES),
    sealer: security.sealer,
    storage: core.storage,
    events: core.events,
    systemContext: () => auditSystemContext('test'),
  });
  return {
    db,
    prisma,
    core,
    service,
    security,
    close: async () => {
      await prisma.$disconnect();
      await db.drop();
    },
  };
}

/** Exécute `fn` dans une transaction Prisma. */
export function inTx<T>(prisma: PrismaClient, fn: (tx: TxClient) => Promise<T>): Promise<T> {
  return prisma.$transaction((tx) => fn(tx as unknown as TxClient), { timeout: 60_000 });
}

/** Altère un événement en base comme le ferait le propriétaire du schéma (test de qualification). */
export async function tamper(env: AuditEnv, sql: string, values: unknown[]): Promise<void> {
  await env.db.pg.query('BEGIN');
  await env.db.pg.query('ALTER TABLE audit_events DISABLE TRIGGER audit_events_append_only');
  await env.db.pg.query(sql, values);
  await env.db.pg.query('ALTER TABLE audit_events ENABLE TRIGGER audit_events_append_only');
  await env.db.pg.query('COMMIT');
}
