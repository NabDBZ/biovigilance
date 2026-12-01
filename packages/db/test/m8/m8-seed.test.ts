// Amorçage de M8 : idempotent, compte de service sans permission d'écriture sur un autre module.
// REQ-M8-001 (lecture seule : aucune permission d'écriture hors M8 et documents de M8).
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  M8_CLASSIFICATION_CODE,
  M8_SERVICE_ACCOUNT_ID,
  M8_SERVICE_ROLE,
  M8_SERVICE_ROLE_PERMISSIONS,
  seedM8,
} from '../../seed/m8/index.js';
import { createScratchDb, hasDatabase, migrateDeploy, type ScratchDb } from '../helpers.js';

describe('M8 amorçage : permissions du compte de service', () => {
  it('lecture des agrégats, commande du travailleur et documents de M8 seulement', () => {
    const forbidden = /\.(create|update|delete|write|submit|approve|sign|manage|record)$/;
    for (const p of M8_SERVICE_ROLE_PERMISSIONS) {
      const allowed =
        p.startsWith('m8.') || p.startsWith('core.document.') || p === 'core.deadline.read';
      if (!allowed) expect(p, p).toMatch(/\.(aggregate\.read|gvp_dashboard\.read)$/);
      if (!p.startsWith('m8.') && !p.startsWith('core.document.')) expect(p).not.toMatch(forbidden);
    }
  });
});

describe.skipIf(!hasDatabase)('M8 amorçage (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  beforeAll(async () => {
    db = await createScratchDb('m8_seed');
    await migrateDeploy(db.url);
    prisma = new PrismaClient({ datasourceUrl: db.url });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('idempotent : deux exécutions, un seul compte, un rôle, un nœud de classement', async () => {
    await seedM8(prisma);
    await seedM8(prisma);
    const role = await prisma.role.findUnique({ where: { code: M8_SERVICE_ROLE } });
    expect(role?.permissions).toEqual([...M8_SERVICE_ROLE_PERMISSIONS]);
    const user = await prisma.user.findUnique({ where: { id: M8_SERVICE_ACCOUNT_ID } });
    expect(user?.isServiceAccount).toBe(true);
    expect(
      await prisma.userRoleAssignment.count({ where: { userId: M8_SERVICE_ACCOUNT_ID } }),
    ).toBe(1);
    const node = await prisma.classificationNode.findUnique({
      where: { code: M8_CLASSIFICATION_CODE },
    });
    expect(node?.defaultRetentionClass).toBe('PV_RECORDS_25Y');
  });
});
