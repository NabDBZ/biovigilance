// M3-05 : planificateur, exécutions et couverture (REQ-M3-001, REQ-M3-005, REQ-M3-008,
// REQ-M3-020). PubMed simulé (notices synthétiques) ; aucun appel réseau.
import { addDays } from '@biovigil/contracts/m3';
import { describe, expect, it } from 'vitest';
import { PubmedError } from '../connectors/pubmed/connector.js';
import { approvedStrategy, at, pubmedOnly, synthRecord } from '../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';

const runRef = (id: string) => ({ module: 'm3' as const, type: 'm3_lit_run', id: id as never });

describe('M3-05 exécutions PubMed', () => {
  it('REQ-M3-001 : échéance du cycle = windowTo + fréquence (14 j → 2027-01-28)', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, {
      effectiveFrom: '2027-01-01',
      frequencyDays: 14,
    });
    at(t, '2027-01-15');
    const [run] = await t.runs.planDue(t.system());
    expect(run).toMatchObject({
      status: 'completed',
      windowFrom: '2027-01-01',
      windowTo: '2027-01-14',
    });
    const dl = (await t.biz.deadlines.listForEntity(runRef(run!.id))).find(
      (d) => d.rule === 'M3_LIT_SEARCH_CYCLE',
    );
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-01-28T23:59:59-05:00'));
    expect(await t.runs.planDue(t.system(), '2027-01-22')).toHaveLength(0);
  });

  it('REQ-M3-008 : 0 résultat → SearchRecord (results_count=0) et statut completed', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(run).toMatchObject({ status: 'completed', retrievedCount: 0, reportedCount: 0 });
    expect(t.searchRecords.get(run.searchRecordId!)).toMatchObject({
      resultsCount: 0,
      source: 'literature',
      sourceModule: 'm3',
    });
    expect(run.rawAttachmentId).not.toBeNull();
    expect(t.core.events.published('literature.run.completed')).toHaveLength(1);
  });

  it('REQ-M3-020 : plus de 10 000 notices → bissection, union = fenêtre d’origine', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, {
      effectiveFrom: '2027-01-01',
    });
    t.pubmed.records = [
      synthRecord('99001001', '2027-01-05'),
      synthRecord('99001002', '2027-01-25'),
    ];
    t.pubmed.countFor = (w) =>
      w.to === '2027-01-31' && w.from <= '2027-01-01' ? 15_000 : undefined;
    at(t, '2027-02-01');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(run).toMatchObject({
      windowFrom: '2027-01-01',
      windowTo: '2027-01-31',
      status: 'completed',
      retrievedCount: 2,
    });
    const children = (await t.store.list('runs', { splitParentRunId: run.id })).sort((a, b) =>
      a.windowFrom.localeCompare(b.windowFrom),
    );
    expect(children.map((c) => [c.windowFrom, c.windowTo])).toEqual([
      ['2027-01-01', '2027-01-16'],
      ['2027-01-17', '2027-01-31'],
    ]);
    expect(children.every((c) => c.status === 'completed' && c.searchRecordId)).toBe(true);
  });

  it('REQ-M3-005, REQ-M3-008 : échec puis relance sans écart de couverture', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, {
      effectiveFrom: '2027-01-01',
    });
    at(t, '2027-01-15');
    await t.runs.planDue(t.system());
    at(t, '2027-01-21');
    t.pubmed.failures.push(new PubmedError('pubmed.http_503', true));
    const failed = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(failed).toMatchObject({ status: 'failed', error: 'pubmed.http_503', attempts: 1 });
    expect(t.core.events.published('literature.run.failed')).toHaveLength(1);
    at(t, '2027-01-23');
    const ok = await t.runs.retry(t.as('pv_specialist'), failed.id);
    expect(ok).toMatchObject({
      status: 'completed',
      windowFrom: '2027-01-14',
      windowTo: '2027-01-22',
      attempts: 2,
    });
    const cov = await t.coverage.get(t.as('pv_specialist'), {
      substanceId: SYNTH_SUBSTANCES.oxycodone,
      from: '2027-01-01',
      to: '2027-01-22',
    });
    expect(cov.gaps).toEqual([]);
  });

  it('REQ-M3-008 : aucun écart sur 2 ans simulés (changement de version, échecs relancés)', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const v1 = await approvedStrategy(t, SYNTH_SUBSTANCES.methadone, {
      effectiveFrom: '2027-01-01',
    });
    let day = '2027-01-02';
    let n = 0;
    while (day <= '2028-12-31') {
      at(t, day);
      if (day === '2027-09-01') {
        const d = await t.strategies.create(v1.author, {
          substanceId: SYNTH_SUBSTANCES.methadone,
          basedOnVersionId: v1.strategy.id,
        });
        await t.strategies.patch(v1.author, d.strategy.id, {
          effectiveFrom: '2027-09-15',
          frequencyDays: 10,
        });
        await t.strategies.submit(v1.author, d.strategy.id);
        const { proofFor } = await import('../test-support/helpers.js');
        const ch = await t.strategies.signChallenge(v1.head, d.strategy.id);
        await t.strategies.approve(v1.head, d.strategy.id, { esign: proofFor(t, v1.head, ch) });
      }
      await t.strategies.activateDue(t.system(), day);
      if (++n % 37 === 0) t.pubmed.failures.push(new PubmedError('pubmed.http_500', true));
      await t.runs.planDue(t.system(), day).catch((e) => {
        throw new Error(`${day} ${JSON.stringify(e)} ${e.stack}`);
      });
      for (const f of await t.store.list('runs', { status: 'failed' })) {
        if (f.splitParentRunId === null) await t.runs.retry(t.as('pv_specialist'), f.id);
      }
      day = addDays(day, 1);
    }
    const cov = await t.coverage.compute(SYNTH_SUBSTANCES.methadone, '2027-01-01', '2028-12-20');
    expect(cov.gaps).toEqual([]);
    const runs = await t.store.list('runs', { status: 'completed' });
    expect(runs.length).toBeGreaterThan(60);
  });

  it('passe quotidienne : activation, relance automatique (≤ 3 tentatives), planification', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, { effectiveFrom: '2027-01-01' });
    at(t, '2027-01-08');
    t.pubmed.failures.push(new PubmedError('pubmed.http_500', true));
    expect(await t.daily.daily('2027-01-08')).toMatchObject({ runs: 1, retried: 0 });
    at(t, '2027-01-09');
    expect(await t.daily.daily('2027-01-09')).toMatchObject({ runs: 0, retried: 1 });
    const [run] = await t.store.list('runs', { status: 'completed' });
    expect(run).toMatchObject({ windowFrom: '2027-01-01', windowTo: '2027-01-08', attempts: 2 });
  });

  it('REQ-M3-021 : source manuelle → manual_pending, tâche et échéance M3_LIT_MANUAL_IMPORT', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.embase,
    });
    expect(run.status).toBe('manual_pending');
    const dls = await t.biz.deadlines.listForEntity(runRef(run.id));
    expect(dls.map((d) => d.rule)).toEqual(['M3_LIT_MANUAL_IMPORT']);
  });
});
