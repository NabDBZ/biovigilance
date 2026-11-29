// M3-13 : contrôle qualité du tri (REQ-M3-004) : échantillon, aveugle, séparation des tâches.
import { describe, expect, it } from 'vitest';
import { approvedStrategy, at, pubmedOnly, synthRecord } from '../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';
import { M3_QC_MIN_SAMPLE, previousMonth } from './qc.service.js';

const sub = SYNTH_SUBSTANCES.oxycodone;

async function bed(n: number) {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  const s = await approvedStrategy(t, sub, { effectiveFrom: '2027-01-01' });
  t.pubmed.records = Array.from({ length: n }, (_, i) =>
    synthRecord(String(99100000 + i), '2027-01-03'),
  );
  at(t, '2027-01-08');
  await t.runs.create(t.as('pv_specialist'), {
    strategyId: s.strategy.id,
    sourceId: SYNTH_SOURCES.pubmed,
  });
  const author = t.as('pv_specialist', 'trieur-l1');
  await t.screening.decideBatch(
    author,
    (await t.screening.queue(author, { level: 'L1' })).map((q) => ({
      articleId: q.articleId,
      substanceId: sub,
      level: 'L1',
      l1Decision: 'not_relevant',
      notRelevantReason: 'no_safety_content',
      rationale: 'SYNTH',
    })),
  );
  return { t, author };
}

describe('M3-13 contrôle qualité', () => {
  it('échantillon mensuel : 10 %, au moins 20 ; échéance M3_LIT_QC_SAMPLE', async () => {
    const { t } = await bed(250);
    at(t, '2027-02-01');
    const out = await t.daily.daily('2027-02-01');
    expect(out.qcSampled).toBe(true);
    const s = await t.qc.sample(t.as('qa'), { month: '2027-01' });
    expect(s.screeningIds).toHaveLength(25);
    expect(previousMonth('2027-03-01')).toBe('2027-02');
    const small = await bed(30);
    at(small.t, '2027-02-01');
    await small.t.daily.daily('2027-02-01');
    expect(
      (await small.t.qc.sample(small.t.as('qa'), { month: '2027-01' })).screeningIds,
    ).toHaveLength(M3_QC_MIN_SAMPLE);
  });

  it('séparation des tâches : l’auteur de la décision L1 ne peut pas la revoir ; désaccord → réexamen en file L1', async () => {
    const { t, author } = await bed(20);
    at(t, '2027-02-01');
    await t.daily.daily('2027-02-01');
    const { screeningIds } = await t.qc.sample(t.as('qa'), { month: '2027-01' });
    await expect(
      t.qc.decide(author, { screeningId: screeningIds[0], qcDecision: 'not_relevant' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', i18nKey: 'm3.errors.segregation_of_duties' });
    const qa = t.as('qa', 'second-reviseur');
    await t.qc.decide(qa, { screeningId: screeningIds[0], qcDecision: 'potential_icsr' });
    for (const id of screeningIds.slice(1))
      await t.qc.decide(qa, { screeningId: id, qcDecision: 'not_relevant' });
    expect(await t.qc.stats('2027-01')).toMatchObject({
      reviewed: 20,
      disagreements: 1,
      disagreementRate: 0.05,
      reexamined: 1,
    });
    expect(await t.screening.queue(t.as('pv_specialist'), { level: 'L1' })).toHaveLength(1);
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_qc_sample',
      id: (await import('./qc.service.js')).qcSampleId('2027-01'),
    });
    expect(dl[0]?.status).toBe('met');
  });
});
