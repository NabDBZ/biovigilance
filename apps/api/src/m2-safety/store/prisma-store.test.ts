// Dépôt PostgreSQL de M2 sur une base jetable migrée (M2-01, M2-03) : conversions de dates,
// décimaux et JSON, contraintes traduites, numérotation. Données synthétiques.
import { isBiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaM2Transactions } from '../common/prisma-transactions.js';
import { createM2ScratchDb, hasDatabase, type M2ScratchDb } from '../test-support/scratch-db.js';
import type { ReportRecord, ScheduleRecord } from './model.js';
import { PrismaM2Store } from './prisma-store.js';

const SUBSTANCE = '019ac200-0000-7000-8000-00000000a001';
const id = (n: number) => `019ac200-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;
const ctx = {
  actor: { id: id(1) },
  locale: 'fr',
  correlationId: 'test',
} as unknown as RequestContext;

describe.skipIf(!hasDatabase)('PrismaM2Store (PostgreSQL)', () => {
  let db: M2ScratchDb;
  let prisma: PrismaClient;
  let store: PrismaM2Store;
  let tx: PrismaM2Transactions;

  const schedule = (): ScheduleRecord => ({
    id: id(0x100),
    substanceId: SUBSTANCE,
    productIds: [],
    presentationIds: [id(0x200)],
    anchor: 'ibd',
    anchorDate: '1998-06-15',
    periodMonths: 12,
    firstPeriodStart: '2027-02-01',
    defaultFormat: 'pbrer',
    contractedPartnerId: null,
    justification: null,
    approvedDocumentVersionId: null,
    approvedAt: null,
    approvedSignatureId: null,
    active: true,
    createdAt: '2027-01-15T15:00:00.000Z',
    updatedAt: '2027-01-15T15:00:00.000Z',
    deletedAt: null,
    deletedReason: null,
  });

  const report = (n: number, start: string, end: string): ReportRecord => ({
    id: id(0x300 + n),
    number: `BIO-ASR-2027-${String(n).padStart(4, '0')}`,
    type: 'asr',
    scheduleId: id(0x100),
    substanceId: SUBSTANCE,
    presentationIds: [id(0x200)],
    format: 'pbrer',
    periodStart: start,
    periodEnd: end,
    dataLockedAt: null,
    status: 'scheduled',
    documentId: null,
    finalVersionId: null,
    noteToReviewerVersionId: null,
    rsiDocumentVersionId: null,
    licensorPbrerAttachmentId: null,
    foreignReviewAttachmentIds: [],
    sigChangeConclusion: 'pending',
    sigChangeRationale: null,
    language: 'fr',
    hcRequestId: null,
    submissionId: null,
    retentionUntil: '2052-01-15',
    createdAt: '2027-01-15T15:00:00.000Z',
    updatedAt: '2027-01-15T15:00:00.000Z',
    deletedAt: null,
    deletedReason: null,
  });

  beforeAll(async () => {
    db = await createM2ScratchDb('store');
    await db.client.query(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at)
       VALUES ($1, 'SYNTH-x', 'SYNTH-x', 'none', 'none', now())`,
      [SUBSTANCE],
    );
    prisma = new PrismaClient({ datasources: { db: { url: db.url } } });
    store = new PrismaM2Store(prisma);
    tx = new PrismaM2Transactions(prisma);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.close();
  });

  it('écrit et relit un calendrier et des rapports (dates civiles, horodatages)', async () => {
    await tx.run(ctx, (t) => store.insert(t, 'schedule', schedule()));
    await tx.run(ctx, (t) => store.insert(t, 'report', report(1, '2027-02-01', '2027-06-14')));
    expect(await store.get('schedule', id(0x100))).toEqual(schedule());
    const [r] = await store.find('report', { scheduleId: id(0x100) });
    expect(r).toEqual(report(1, '2027-02-01', '2027-06-14'));
  });

  it('traduit le chevauchement de périodes (REQ-M2-002) et annule la transaction', async () => {
    const err = await tx
      .run(ctx, async (t) => {
        await store.insert(t, 'report', report(2, '2027-06-15', '2028-06-14'));
        await store.insert(t, 'report', report(3, '2028-06-01', '2029-05-31'));
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.period_overlap');
    expect(await store.find('report', { scheduleId: id(0x100) })).toHaveLength(1);
  });

  it('met à jour, exclut les supprimés logiquement et numérote sans trou', async () => {
    await tx.run(ctx, (t) =>
      store.update(t, 'schedule', {
        ...schedule(),
        active: false,
        deletedAt: '2027-02-01T00:00:00.000Z',
        deletedReason: 'SYNTH',
      }),
    );
    expect(await store.find('schedule', { substanceId: SUBSTANCE })).toEqual([]);
    expect(await store.find('schedule', {}, { includeDeleted: true })).toHaveLength(1);
    const a = await tx.run(ctx, (t) => store.nextNumber(t, 'SIG', 2027));
    const b = await tx.run(ctx, (t) => store.nextNumber(t, 'SIG', 2027));
    expect([a, b]).toEqual(['BIO-SIG-2027-0001', 'BIO-SIG-2027-0002']);
  });
});
