// Dépôt PostgreSQL de M3 (`PrismaM3Store`) sur une base jetable migrée (M3-01, M3-03) :
// conversions (dates, instants, octets, décimaux), unicités et contrôles traduits en erreurs
// typées, ajout seulement. Données 100 % synthétiques.
import { randomUUID } from 'node:crypto';
import type { RequestContext, TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunRow, StrategyRow } from '../../src/m3-literature/store/model.js';
import { PrismaM3Store } from '../../src/m3-literature/store/prisma-store.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../support/scratch-db.js';

const id = () => randomUUID() as UUID;
const NOW = '2027-01-15T07:00:00.000Z' as never;

describe.skipIf(!hasDatabase)('M3 — PrismaM3Store (PostgreSQL)', () => {
  let db: ScratchDb;
  let store: PrismaM3Store;
  const userId = id();
  const substanceId = id();
  const sourceId = id();
  const ctx = {
    actor: { kind: 'system', id: userId, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: 'c',
  } as unknown as RequestContext;
  const tx = <T>(fn: (tctx: TxRequestContext) => Promise<T>): Promise<T> =>
    db.prisma.$transaction((t) => fn({ ...ctx, tx: t as unknown as TxClient }));
  const code = (p: Promise<unknown>) =>
    p.then(
      () => 'ok',
      (e: { i18nKey?: string }) => e.i18nKey ?? String(e),
    );

  const strategy = (over: Partial<StrategyRow> = {}): StrategyRow => ({
    id: id(),
    substanceId,
    version: 1,
    status: 'draft',
    frequencyDays: 7,
    riskJustification: null,
    relevanceCriteria: 'SYNTH',
    includeClass: true,
    effectiveFrom: '2027-01-01' as never,
    effectiveTo: null,
    documentId: null,
    approvedVersionId: null,
    authorId: userId,
    approverId: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    deletedReason: null,
    ...over,
  });

  beforeAll(async () => {
    db = await createScratchDb('m3_store');
    store = new PrismaM3Store(db.prisma);
    await db.prisma.user.create({
      data: {
        id: userId,
        oidcIssuer: 'https://login.example.test',
        oidcSubject: 'synth-m3',
        email: 'synth-m3@exemple.test',
        displayName: 'SYNTH M3',
      },
    });
    await db.prisma.substance.create({
      data: {
        id: substanceId,
        innFr: 'synthétine',
        innEn: 'synthetine',
        rsdSchedule: 'none',
        symbol: 'none',
      },
    });
  }, 180_000);
  afterAll(async () => {
    await db?.drop();
  });

  it('stratégie, terme, requête, exécution, article : aller-retour typé', async () => {
    const s = strategy();
    const queryId = id();
    const runId = id();
    const articleId = id();
    const recordId = id();
    await tx(async (t) => {
      await store.insert(t, 'sources', {
        id: sourceId,
        code: 'pubmed',
        name: 'PubMed',
        accessMode: 'api',
        issn: null,
        importFormats: ['pubmed_xml'],
        reviewEveryDays: null,
        licenceId: null,
        indexedInPubmed: null,
        active: true,
        updatedAt: NOW,
      });
      await store.insert(t, 'strategies', s);
      await store.insert(t, 'terms', {
        id: id(),
        strategyId: s.id,
        category: 'inn',
        value: 'synthétine',
        language: 'fr',
        createdAt: NOW,
        deletedAt: null,
      });
      await store.insert(t, 'queries', {
        id: queryId,
        strategyId: s.id,
        sourceId,
        queryText: 'synthetine[tiab]',
        queryHash: 'a'.repeat(64),
        limits: null,
        createdAt: NOW,
        deletedAt: null,
      });
      await db.prisma.searchRecord.create({
        data: {
          id: recordId,
          source: 'literature',
          sourceModule: 'm3',
          query: 'q',
          runAt: new Date(),
          resultsCount: 0,
        },
      });
      const run: RunRow = {
        id: runId,
        strategyId: s.id,
        queryId,
        sourceId,
        windowFrom: '2027-01-01' as never,
        windowTo: '2027-01-14' as never,
        dateField: 'edat',
        scheduledFor: NOW,
        startedAt: NOW,
        completedAt: NOW,
        executedById: null,
        status: 'completed',
        reportedCount: 0,
        retrievedCount: 0,
        newCount: 0,
        duplicateCount: 0,
        splitParentRunId: null,
        attempts: 1,
        error: null,
        rawAttachmentId: null,
        evidenceAttachmentId: null,
        searchRecordId: recordId,
        countMismatchJustification: null,
        deadlineId: null,
        createdAt: NOW,
      };
      await store.insert(t, 'runs', run);
      await store.insert(t, 'articles', {
        id: articleId,
        pmid: '99000001',
        doi: '10.9999/synthetic.001',
        embasePui: null,
        fingerprint: 'b'.repeat(64),
        title: 'SYNTH',
        abstract: null,
        authors: [{ last: 'Côté' }],
        correspondingAuthorContact: Buffer.from('chiffré').toString('base64'),
        journal: null,
        pubYear: 2027,
        pubDate: null,
        language: 'fre',
        publicationTypes: ['Case Reports'],
        isConferenceAbstract: false,
        retracted: false,
        firstRetrievedAt: NOW,
        receivedByContractorAt: null,
        contractorPartnerId: null,
        metadataVersion: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await store.insert(t, 'hits', {
        id: id(),
        runId,
        articleId,
        rawRecord: { pmid: '99000001' },
        dedupeStatus: 'new',
        matchedBy: null,
        createdAt: NOW,
      });
    });
    expect(await store.get('runs', runId)).toMatchObject({
      windowFrom: '2027-01-01',
      windowTo: '2027-01-14',
      status: 'completed',
      completedAt: NOW,
    });
    const a = await store.get('articles', articleId);
    expect(a).toMatchObject({ authors: [{ last: 'Côté' }], publicationTypes: ['Case Reports'] });
    expect(Buffer.from(a!.correspondingAuthorContact!, 'base64').toString()).toBe('chiffré');
    expect(await store.list('runs', { sourceId, status: 'completed' })).toHaveLength(1);
    expect(await store.list('articles', { pmid: '99000001' })).toHaveLength(1);
    const [hit] = await store.list('hits', { runId });
    expect(await code(tx((t) => store.update(t, 'hits', { ...hit!, matchedBy: 'pmid' })))).toBe(
      'm3.errors.append_only',
    );
    expect(await code(tx((t) => store.insert(t, 'articles', { ...a!, id: id() })))).toBe(
      'm3.errors.unique_violation',
    );
  });

  it('contrôles et index partiel traduits (fréquence, stratégie active unique)', async () => {
    expect(
      await code(
        tx((t) => store.insert(t, 'strategies', strategy({ version: 2, frequencyDays: 21 }))),
      ),
    ).toBe('m3.errors.constraint_violation');
    await tx((t) => store.insert(t, 'strategies', strategy({ version: 3, status: 'active' })));
    expect(
      await code(
        tx((t) => store.insert(t, 'strategies', strategy({ version: 4, status: 'active' }))),
      ),
    ).toBe('m3.errors.unique_violation');
  });

  it('copie avec coût décimal', async () => {
    const [article] = await store.list('articles', { pmid: '99000001' });
    const copyId = id();
    await tx((t) =>
      store.insert(t, 'copies', {
        id: copyId,
        articleId: article!.id,
        attachmentId: null,
        acquisitionChannel: 'pay_per_view',
        licenceId: null,
        openAccessLicence: null,
        requestedAt: NOW,
        receivedAt: null,
        cost: '35.50',
        currency: 'CAD',
        restrictions: null,
        sharedWithHcAt: null,
        sharedWithHcRequestRef: null,
        translationAttachmentId: null,
      }),
    );
    expect(await store.get('copies', copyId)).toMatchObject({
      cost: '35.50',
      currency: 'CAD',
      requestedAt: NOW,
    });
  });
});
