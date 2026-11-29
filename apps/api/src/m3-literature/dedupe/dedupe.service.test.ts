// M3-07 : dédoublonnage (REQ-M3-006). Notices synthétiques ; M1 simulé (DC-M3-02).
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import type { ParsedRecord } from '../connectors/record.js';
import { approvedStrategy, at, pubmedOnly, synthRecord } from '../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';
import { similarity } from './dedupe.service.js';

const rec = (over: Partial<ParsedRecord>): ParsedRecord => ({
  title: 'Synthetic hepatotoxicity after methylphenidate in an adolescent',
  authors: [{ last: 'Tremblay-Synth' }],
  pubYear: 2027,
  publicationTypes: ['Journal Article'],
  retracted: false,
  isConferenceAbstract: false,
  raw: {},
  ...over,
});

async function bed() {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  const s = await approvedStrategy(t, SYNTH_SUBSTANCES.methylphenidate, {
    effectiveFrom: '2027-01-01',
  });
  return { t, s };
}

async function ingest(
  t: Awaited<ReturnType<typeof bed>>['t'],
  strategyId: UUID,
  records: ParsedRecord[],
) {
  const [query] = await t.store.list('queries', { strategyId });
  const run = {
    id: crypto.randomUUID() as UUID,
    strategyId,
    queryId: query!.id,
    sourceId: SYNTH_SOURCES.pubmed,
  } as never;
  await t.core.transactions.run(t.core.ctx, (tctx) =>
    t.store.insert(tctx, 'runs', {
      ...(run as object),
      windowFrom: '2027-01-01',
      windowTo: '2027-01-07',
      dateField: 'edat',
      scheduledFor: '2027-01-08T07:00:00Z',
      startedAt: null,
      completedAt: null,
      executedById: null,
      status: 'running',
      reportedCount: null,
      retrievedCount: null,
      newCount: null,
      duplicateCount: null,
      splitParentRunId: null,
      attempts: 1,
      error: null,
      rawAttachmentId: null,
      evidenceAttachmentId: null,
      searchRecordId: null,
      countMismatchJustification: null,
      deadlineId: null,
      createdAt: '2027-01-08T07:00:00Z',
    } as never),
  );
  const r = await t.core.transactions.run(t.core.ctx, (tctx) =>
    t.dedupe.ingest(tctx, run, records),
  );
  return { ...r, hits: await t.store.list('hits', { runId: (run as { id: UUID }).id }) };
}

describe('M3-07 dédoublonnage (REQ-M3-006)', () => {
  it('même PMID dans deux exécutions : duplicate_prior ; DOI normalisé ; PUI', async () => {
    const { t, s } = await bed();
    t.pubmed.records = [synthRecord('99000001', '2027-01-03', { doi: '10.9999/SYNTHETIC.001' })];
    at(t, '2027-01-08');
    const r1 = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(r1).toMatchObject({ newCount: 1, duplicateCount: 0 });
    const [article] = await t.store.list('articles', { pmid: '99000001' });
    expect(article?.doi).toBe('10.9999/synthetic.001');
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_article',
      id: article!.id,
    });
    expect(dl.map((d) => d.rule)).toEqual(['M3_LIT_L1_SCREEN']);
    // Deuxième exécution (chevauchement d'un jour + 7 j sur edat) : même notice.
    at(t, '2027-01-15');
    const r2 = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(r2).toMatchObject({ newCount: 0, duplicateCount: 1 });
    const [hit] = await t.store.list('hits', { runId: r2.id });
    expect(hit).toMatchObject({ dedupeStatus: 'duplicate_prior', matchedBy: 'pmid' });
    const byDoi = await ingest(t, s.strategy.id, [
      rec({ doi: 'https://doi.org/10.9999/synthetic.001' }),
    ]);
    expect(byDoi.hits[0]).toMatchObject({
      dedupeStatus: 'duplicate_prior',
      matchedBy: 'doi',
      articleId: article!.id,
    });
    const pui = await ingest(t, s.strategy.id, [
      rec({ embasePui: 'L2027000001', title: 'Other synthetic title', authors: [{ last: 'Zed' }] }),
    ]);
    const again = await ingest(t, s.strategy.id, [
      rec({ embasePui: 'L2027000001', title: 'Other synthetic title', authors: [{ last: 'Zed' }] }),
    ]);
    expect(pui.newCount).toBe(1);
    expect(again.hits[0]).toMatchObject({ dedupeStatus: 'duplicate_prior', matchedBy: 'pui' });
  });

  it('empreinte, doublon dans l’exécution, notice mise à jour (résumé ajouté, rétractation)', async () => {
    const { t, s } = await bed();
    const first = await ingest(t, s.strategy.id, [
      rec({}),
      rec({ title: 'Synthetic hepatotoxicity after methylphenidate in an adolescent.' }),
    ]);
    expect(first).toMatchObject({ newCount: 1, duplicateCount: 1 });
    expect(first.hits).toHaveLength(1);
    const upd = await ingest(t, s.strategy.id, [
      rec({ abstract: 'Synthetic abstract now available.' }),
    ]);
    expect(upd.hits[0]).toMatchObject({ dedupeStatus: 'updated_prior', matchedBy: 'fingerprint' });
    const [a] = await t.store.list('articles');
    expect(a).toMatchObject({ metadataVersion: 2, abstract: 'Synthetic abstract now available.' });
    const ret = await ingest(t, s.strategy.id, [
      rec({ retracted: true, publicationTypes: ['Retracted Publication'] }),
    ]);
    expect(ret.hits[0]?.dedupeStatus).toBe('updated_prior');
  });

  it('similarité ≥ 0,92 avec le même premier auteur : fusion proposée, jamais automatique', async () => {
    const { t, s } = await bed();
    await ingest(t, s.strategy.id, [rec({ pmid: '99000011' })]);
    const near = await ingest(t, s.strategy.id, [
      rec({
        title: 'Synthetic hepatotoxicity after methylphenidate in adolescents',
        pubYear: 2026,
      }),
    ]);
    expect(near.newCount).toBe(1);
    expect(near.hits[0]?.matchedBy).toBe('trigram');
    const proposals = await t.dedupe.mergeProposals(t.as('pv_specialist'));
    expect(proposals).toHaveLength(1);
    expect(proposals[0]!.similarity).toBeGreaterThanOrEqual(0.92);
    await t.dedupe.decideMerge(
      t.as('pv_specialist'),
      proposals[0]!.hitId,
      true,
      'SYNTH même article',
    );
    expect(await t.store.list('articles')).toHaveLength(2);
    expect(similarity('abc def', 'xyz')).toBe(0);
  });

  it('contrôle croisé avec M1 (DC-M3-02)', async () => {
    const { t } = await bed();
    t.m1.existing.push({
      doi: '10.9999/synthetic.001',
      caseId: crypto.randomUUID() as UUID,
      caseNumber: 'BIO-ICSR-2027-000001',
      literaturePatientIndex: '1',
    });
    expect(
      await t.dedupe.m1Cases(t.as('pv_specialist'), { pmid: null, doi: '10.9999/synthetic.001' }),
    ).toHaveLength(1);
    expect(await t.dedupe.m1Cases(t.as('pv_specialist'), { pmid: null, doi: null })).toEqual([]);
  });
});
