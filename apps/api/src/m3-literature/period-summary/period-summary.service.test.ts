// M3-14 : synthèse de période vers M2 (REQ-M3-008, REQ-M3-014, REQ-M3-015). Données synthétiques.
import { safetyReportDataLocked, type UUID } from '@biovigil/contracts';
import { addDays } from '@biovigil/contracts/m3';
import { describe, expect, it } from 'vitest';
import {
  approvedStrategy,
  at,
  confirmOutcome,
  pubmedOnly,
  synthRecord,
} from '../test-support/helpers.js';
import {
  SYNTH_SOURCES,
  SYNTH_SUBSTANCES,
  createM3TestBed,
  type M3TestBed,
} from '../test-support/setup.js';

const sub = SYNTH_SUBSTANCES.lisdexamfetamine;

/** Exécutions quotidiennes planifiées de `from` à `to` (inclus). */
async function simulate(t: M3TestBed, from: string, to: string) {
  for (let d = from; d <= to; d = addDays(d, 1)) {
    at(t, d);
    await t.daily.daily(d);
  }
}

async function lock(t: M3TestBed, periodStart: string, periodEnd: string) {
  await t.core.transactions.run(t.core.ctx, (tctx) =>
    t.core.events.forModule('m2').publish(tctx, safetyReportDataLocked, {
      reportId: '019ad3f0-0000-7000-8000-000000000001' as UUID,
      substanceId: sub,
      periodStart,
      periodEnd,
      lockedAt: t.clock.now().toISOString() as never,
    }),
  );
  await t.core.flush();
}

describe('M3-14 synthèse de période', () => {
  it('REQ-M3-015 : safety.report.data_locked, couverture complète → literature.period_summary.ready (coverageOk)', async () => {
    const t = await createM3TestBed('2027-06-01T15:00:00Z');
    await pubmedOnly(t);
    await approvedStrategy(t, sub, { effectiveFrom: '2027-06-15' });
    t.pubmed.records = [
      synthRecord('99000401', '2027-09-10', { journal: 'Synthetic Pharmacoepi', pubYear: 2027 }),
    ];
    await simulate(t, '2027-06-16', '2028-06-20');
    // Constat RSA et cas confirmés pendant la période.
    const [article] = await t.store.list('articles', { pmid: '99000401' });
    const spec = t.as('pv_specialist');
    await t.screening.decide(spec, {
      articleId: article!.id,
      substanceId: sub,
      level: 'L1',
      l1Decision: 'potential_icsr',
      rationale: 'SYNTH',
    });
    await t.screening.decide(spec, {
      articleId: article!.id,
      substanceId: sub,
      level: 'L2',
      rationale: 'SYNTH',
      criteriaChecklist: [
        { patientIndex: 1, reporter: true, patient: true, product: true, reaction: true },
      ],
    });
    const [c, f] = await t.outcomes.propose(spec, article!.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1, summary: 'Réaction synthétique' },
      { substanceId: sub, type: 'asr_relevant', summary: 'Étude de groupe synthétique' },
    ]);
    await confirmOutcome(t, c!.id);
    await confirmOutcome(t, f!.id);
    t.clock.set(new Date('2028-06-20T15:00:00Z'));
    await lock(t, '2027-06-15', '2028-06-14');
    const ready = t.core.events.published('literature.period_summary.ready');
    expect(ready).toHaveLength(1);
    expect(ready[0]?.payload).toMatchObject({
      substanceId: sub,
      from: '2027-06-15',
      to: '2028-06-14',
      coverageOk: true,
    });
    const [row] = await t.periodSummary.list(spec);
    expect(row).toMatchObject({ coverageOk: true, counts: { cases: 1, findings: 1 } });
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_period_summary',
      id: row!.id,
    });
    expect(dl[0]).toMatchObject({ rule: 'M3_LIT_PERIOD_SUMMARY', status: 'met' });
    expect(
      t.documents.published
        .filter((d) => d.template === 'TPL-M3-PERIOD-SUMMARY')
        .map((d) => d.language),
    ).toEqual(['fr', 'en']);

    const m2 = t.core.context({
      actor: { kind: 'service', roles: ['svc_m2_synth'], permissions: ['m3.period_summary.read'] },
    });
    const s = await t.periodSummary.get(m2, {
      substanceId: sub,
      from: '2027-06-15',
      to: '2028-06-14',
      asOf: '2028-06-20T15:00:00.000Z',
    });
    expect(s).toMatchObject({ coverageOk: true, gaps: [] });
    expect(s.cases).toHaveLength(1);
    expect(s.findings[0]?.citation).toContain('PMID: 99000401');
    expect(s.runs.length).toBeGreaterThan(40);
    expect(s.runs.every((r) => r.searchRecordId && r.sourceCode === 'pubmed')).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/patientDescriptor|contact|Réaction synthétique/);
    // Reproductible à asOf : décisions confirmées après asOf exclues.
    const before = await t.periodSummary.get(m2, {
      substanceId: sub,
      from: '2027-06-15',
      to: '2028-06-14',
      asOf: '2027-09-01T00:00:00.000Z',
    });
    expect(before.cases).toHaveLength(0);
    expect(before.coverageOk).toBe(false);
  });

  it('REQ-M3-008 : écart de couverture → coverageOk faux, échéance ouverte ; régénération après correction', async () => {
    const t = await createM3TestBed('2027-06-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, sub, { effectiveFrom: '2027-06-15' });
    await simulate(t, '2027-06-16', '2027-07-10');
    t.clock.set(new Date('2027-08-05T15:00:00Z'));
    await lock(t, '2027-06-15', '2027-07-31');
    const [row] = await t.periodSummary.list(t.as('pv_specialist'));
    expect(row).toMatchObject({ coverageOk: false });
    expect(t.core.events.published('literature.period_summary.ready')[0]?.payload).toMatchObject({
      coverageOk: false,
    });
    expect(
      (
        await t.biz.deadlines.listForEntity({
          module: 'm3',
          type: 'm3_period_summary',
          id: row!.id,
        })
      )[0]?.status,
    ).toBe('open');
    await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    const again = await t.periodSummary.regenerate(t.as('pv_specialist'), row!.id);
    expect(again.coverageOk).toBe(true);
    expect(
      (
        await t.biz.deadlines.listForEntity({
          module: 'm3',
          type: 'm3_period_summary',
          id: row!.id,
        })
      )[0]?.status,
    ).toBe('met');
  });
});
