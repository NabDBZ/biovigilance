// Dépôt PostgreSQL de M5 (`createPrismaM5Store`) sur une base jetable migrée : écriture par la
// transaction, conversion des décimaux, clé composite, contrainte de double vérification.
// Données synthétiques.
import type { TxClient, TxRequestContext } from '@biovigil/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createMigratedDb,
  hasDatabase,
  type ScratchDb,
} from '../../m1-icsr/test-support/scratch-db.js';
import { dayToDate } from '../common/dates.js';
import { createPrismaM5Store, type M5Store } from './store.js';

const RA = '019acb00-0000-7000-9000-000000005a01';
const QA = '019acb00-0000-7000-9000-000000005a02';

describe.skipIf(!hasDatabase)('M5 dépôt PostgreSQL', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let store: M5Store;
  const tx = <T>(fn: (t: TxRequestContext) => Promise<T>) =>
    prisma.$transaction((client) =>
      fn({
        actor: { id: RA } as never,
        locale: 'fr',
        correlationId: 'synth',
        tx: client as unknown as TxClient,
      }),
    );

  beforeAll(async () => {
    db = await createMigratedDb('m5store');
    await db.client.query(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at) VALUES
        ($1, 'https://login.example.test', 'synth-m5-ra', 'synth-ra@exemple.test', 'SYNTH RA', now()),
        ($2, 'https://login.example.test', 'synth-m5-qa', 'synth-qa@exemple.test', 'SYNTH QA', now())`,
      [RA, QA],
    );
    prisma = new PrismaClient({ datasourceUrl: db.url });
    store = createPrismaM5Store(prisma);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.close();
  });

  it('frais : décimal converti, état actif exigeant la 2e personne', async () => {
    const row = {
      id: '019acb00-0000-7000-9000-000000005b01',
      code: 'HC_FEE_ADMIN_SUB',
      version: 1,
      labelFr: 'Présentation administrative',
      labelEn: 'Administrative submission',
      amountCad: 1049,
      unit: 'per_submission',
      effectiveFrom: dayToDate('2027-04-01'),
      effectiveTo: null,
      smeReductionPct: 50,
      creditIfStdMissed: 25,
      billingTrigger: 'decision',
      payableDays: null,
      sourceUrl: 'https://exemple.test/frais',
      verification: 'confirmed' as const,
      searchRecordId: null,
      proposedById: RA,
      verifiedById: null,
      verifiedAt: null,
      status: 'proposed',
    };
    await tx((t) => store.feeSchedules.save(t, row));
    const got = await store.feeSchedules.get(row.id);
    expect(got?.amountCad).toBe(1049);
    await expect(
      tx((t) => store.feeSchedules.save(t, { ...row, status: 'active' })),
    ).rejects.toThrow();
    await tx((t) =>
      store.feeSchedules.save(t, {
        ...row,
        status: 'active',
        verifiedById: QA,
        verifiedAt: new Date(),
      }),
    );
    expect(
      (await store.feeSchedules.list({ code: 'HC_FEE_ADMIN_SUB', status: 'active' })).length,
    ).toBe(1);
  });

  it('plan et dépendance (clé composite)', async () => {
    const b = {
      id: '019acb00-0000-7000-9000-000000005c01',
      scenario: 'D' as const,
      name: 'SYNTH',
      version: 1,
      status: 'draft' as const,
      day0: dayToDate('2026-12-01'),
      importedFrom: null,
      importedSha256: null,
      frozenAt: null,
      signatureDocVersionId: null,
      supersededAt: null,
      changeReason: null,
      createdAt: new Date(),
    };
    const m = (id: string, code: string) => ({
      id,
      baselineId: b.id,
      planCode: code,
      kind: 'milestone' as const,
      name: code,
      phase: null,
      wave: null,
      productIds: [],
      authorizationDetailId: null,
      critical: false,
      baseStartMonth: null,
      baseEndMonth: 1.5,
      baseEndOptMonth: null,
      baseEndPessMonth: null,
      baseStartDate: null,
      baseEndDate: dayToDate('2027-01-15'),
      forecastEndDate: null,
      forecastNote: null,
      forecastInputDate: null,
      actualStartDate: null,
      actualEndDate: null,
      status: 'not_started' as const,
      officialDelayText: null,
      industryDelayText: null,
      ownerPersonId: null,
      sourceRef: 'synthetic',
      deletedAt: null,
      deletedReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await tx(async (t) => {
      await store.baselines.save(t, b);
      await store.milestones.save(t, m('019acb00-0000-7000-9000-000000005c02', 'SYN1'));
      await store.milestones.save(t, m('019acb00-0000-7000-9000-000000005c03', 'SYN2'));
      await store.milestoneDependencies.save(t, {
        milestoneId: '019acb00-0000-7000-9000-000000005c03',
        dependsOnId: '019acb00-0000-7000-9000-000000005c02',
        lagDays: 0,
        soft: false,
      });
    });
    const deps = await store.milestoneDependencies.list({
      milestoneId: '019acb00-0000-7000-9000-000000005c03',
    });
    expect(deps).toHaveLength(1);
    expect((await store.milestones.get('019acb00-0000-7000-9000-000000005c02'))?.baseEndMonth).toBe(
      1.5,
    );
  });
});
