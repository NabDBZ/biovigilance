// M3-15 : tableau de bord, indicateurs (jeu fixe) et paquet de preuves (REQ-M3-008, REQ-M3-016).
import { addDays } from '@biovigil/contracts/m3';
import { describe, expect, it } from 'vitest';
import { readZip } from '../evidence/zip.js';
import {
  approvedStrategy,
  at,
  confirmOutcome,
  pubmedOnly,
  synthRecord,
} from '../test-support/helpers.js';
import { SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';

const sub = SYNTH_SUBSTANCES.oxycodone;

/** Jeu fixe : 4 exécutions, 3 notices (7 récupérations), 2 tris L1, 1 cas transmis. */
async function fixedSet() {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  await approvedStrategy(t, sub, { effectiveFrom: '2027-01-01' });
  t.pubmed.records = [
    synthRecord('99000501', '2027-01-03'),
    synthRecord('99000502', '2027-01-04'),
    synthRecord('99000503', '2027-01-12'),
  ];
  // Passe quotidienne du 2 au 29 janvier : exécutions les 7, 13, 19 et 25 (à l'échéance du cycle).
  for (let d = '2027-01-02'; d <= '2027-01-29'; d = addDays(d, 1)) {
    at(t, d);
    await t.daily.daily(d);
  }
  const spec = t.as('pv_specialist');
  const [a, b] = await t.screening.queue(spec, { level: 'L1' });
  await t.screening.decide(spec, {
    articleId: a!.articleId,
    substanceId: sub,
    level: 'L1',
    l1Decision: 'potential_icsr',
    rationale: 'SYNTH',
  });
  await t.screening.decide(spec, {
    articleId: b!.articleId,
    substanceId: sub,
    level: 'L1',
    l1Decision: 'not_relevant',
    notRelevantReason: 'other_substance',
    rationale: 'SYNTH',
  });
  await t.screening.decide(spec, {
    articleId: a!.articleId,
    substanceId: sub,
    level: 'L2',
    rationale: 'SYNTH',
    criteriaChecklist: [
      { patientIndex: 1, reporter: true, patient: true, product: true, reaction: true },
    ],
  });
  const [o] = await t.outcomes.propose(spec, a!.articleId, [
    { substanceId: sub, type: 'valid_case', patientIndex: 1 },
  ]);
  await confirmOutcome(t, o!.id);
  return t;
}

describe('M3-15 tableau de bord et indicateurs', () => {
  it('dossiers avec état, échéance, responsable et prochaine action ; calendrier sans écart', async () => {
    const t = await fixedSet();
    const d = await t.dashboard.overview(t.as('pv_head'));
    const kinds = new Set(d.items.map((i) => i.kind));
    expect(kinds).toEqual(new Set(['strategy', 'screening_l1', 'case', 'local_source']));
    const l1 = d.items.find((i) => i.kind === 'screening_l1');
    expect(l1).toMatchObject({
      state: 'to_screen_l1',
      ownerRole: 'pv_specialist',
      nextAction: 'screen_l1',
    });
    expect(l1?.dueAt).not.toBeNull();
    expect(d.items.find((i) => i.kind === 'case')).toMatchObject({
      state: 'sent',
      nextAction: 'none',
    });
    const [row] = d.calendar;
    expect(row).toMatchObject({ sourceCode: 'pubmed', gaps: [], nextExpected: '2027-01-31' });
    expect(row?.runs).toHaveLength(4);
  });

  it('indicateurs vérifiés sur le jeu fixe', async () => {
    const t = await fixedSet();
    const { kpis } = await t.dashboard.kpis(t.as('qa'), { from: '2027-01-01', to: '2027-01-31' });
    const k = Object.fromEntries(kpis.map((x) => [x.code, x]));
    expect(k.records_per_run).toMatchObject({ numerator: 7, denominator: 4 });
    expect(k.new_records).toMatchObject({ numerator: 3, denominator: 7 });
    expect(k.duplicate_records).toMatchObject({ numerator: 4, denominator: 7 });
    expect(k.l1_to_l2).toMatchObject({ numerator: 1, denominator: 2, rate: 0.5 });
    expect(k.cases_created).toMatchObject({ numerator: 1, denominator: 1 });
    // Jour 0 le 2027-01-07, transmission le 2027-01-29 : hors délai (cible ≤ 2 j).
    expect(k.cases_handed_off_within_2d).toMatchObject({ numerator: 0, denominator: 1 });
    // Dernière fenêtre jusqu'au 2027-01-24 : 25 au 31 janvier pas encore couverts.
    expect(k.coverage_gap_days?.numerator).toBe(7);
    expect(k.runs_on_time).toMatchObject({ numerator: 4, denominator: 4 });
  });

  it('REQ-M3-008, REQ-M3-016 : paquet de preuves ZIP (index, journal, pièces), WORM, audité', async () => {
    const t = await fixedSet();
    const { jobId } = await t.evidence.create(t.as('qa'), {
      substanceId: sub,
      from: '2027-01-01',
      to: '2027-01-31',
    });
    const job = await t.evidence.get(t.as('qa'), jobId);
    const file = await t.core.storage.get(t.core.ctx, job.fileId);
    const chunks: Uint8Array[] = [];
    const reader = file.stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read())
      chunks.push(r.value as Uint8Array);
    const entries = readZip(Buffer.concat(chunks));
    expect(entries.map((e) => e.name)).toEqual([
      'index.json',
      'journal-executions.json',
      'pieces.json',
    ]);
    expect(entries.every((e) => e.crcOk)).toBe(true);
    const index = JSON.parse(entries[0]!.data.toString('utf8'));
    expect(index).toMatchObject({ runs: 4, strategies: [{ version: 1, status: 'active' }] });
    expect(t.documents.published.map((d) => d.template)).toEqual(
      expect.arrayContaining(['TPL-M3-EVIDENCE-INDEX', 'TPL-M3-RUN-LOG']),
    );
    await expect(
      t.evidence.create(t.as('pv_specialist'), { from: '2027-01-01', to: '2027-01-31' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
