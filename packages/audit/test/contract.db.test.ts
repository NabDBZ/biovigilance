/**
 * Suite de contrat `AuditService` de `@biovigil/testing` (M0-07) exécutée sur
 * `PostgresAuditService` (une base jetable par test : isolation de la chaîne).
 */
import { afterAll, describe } from 'vitest';
import type { RoleCode, TxClient } from '@biovigil/contracts';
import { SEED_IDS } from '@biovigil/testing';
import {
  describeAuditContract,
  type PlatformContractFixture,
} from '@biovigil/testing/contract-tests/platform';
import { hasDatabase } from './db.js';
import { auditEnv, tamper, type AuditEnv } from './env.js';

const envs: AuditEnv[] = [];

async function fixture(): Promise<PlatformContractFixture> {
  const env = await auditEnv('contract', 2);
  envs.push(env);
  const { core, service, prisma } = env;
  return {
    audit: service,
    events: core.events,
    authz: core.authz,
    storage: core.storage,
    pii: core.pii,
    transferGuard: core.transferGuard,
    settings: core.settings,
    referentials: core.referentials,
    context: (roles: RoleCode[]) => core.context({ actor: { roles } }),
    transaction: (ctx, fn) =>
      prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient })),
    deliverEvents: () => core.flush(),
    regulatedEntity: { module: 'm1', type: 'synthetic_case', piiPath: 'patient.initials' },
    tamperAudit: (seq) =>
      tamper(env, "UPDATE audit_events SET reason = 'altération synthétique' WHERE seq = $1", [
        seq.toString(),
      ]),
    organizations: { inQuebec: SEED_IDS.orgBiomed, outsideQuebec: SEED_IDS.orgPartnerIndia },
    authorizeTransfer: async (ctx, input) => {
      await core.transferGuard.authorize(ctx, input);
    },
    overwriteObject: (ctx, fileId, bytes) => core.storage.overwrite(ctx, fileId, bytes),
    now: () => core.clock.now(),
    advanceClock: (ms) => {
      core.clock.advance(ms);
    },
    knownDin: '99000001',
  };
}

describe.skipIf(!hasDatabase)('PostgresAuditService', () => {
  afterAll(async () => {
    await Promise.all(envs.map((e) => e.close()));
  });
  describeAuditContract('PostgresAuditService (PostgreSQL)', fixture);
});
