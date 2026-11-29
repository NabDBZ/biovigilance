// Moteur de détection (M2-12) : calculs PRR et ROR sur un jeu de référence, méthodes de seuil,
// de variation et d'événements désignés, journal d'exécution, revue PSQ et tâche de fond.
// Données 100 % synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { SYNTH, createM2TestBed, type M2TestBed } from '../test-support/setup.js';
import { approveSchedule, scheduleFor, synthCase } from '../test-support/fixtures.js';
import { chiSquareYates, computeDetection, prr, ror, rorCi95 } from './methods.js';

const PT_A = 10019211;
const PT_B = 10041349;

function addCases(t: M2TestBed, n: number, at: string, pt: number, substanceId: UUID, from = 0) {
  for (let i = 0; i < n; i++) {
    t.m1Fake.add({
      substanceId,
      lockedAt: '2027-01-01T00:00:00Z',
      case: synthCase(from + i, {
        receivedAt: at,
        pts: [{ ptCode: pt, socCode: 10029205, meddraVersion: '29.1' }],
      }),
    });
  }
}

describe('M2-12 calculs de disproportionnalité (jeu de référence)', () => {
  const t = { a: 10, b: 90, c: 100, d: 9800 };
  it('PRR, ROR, IC 95 % (Woolf) et χ² de Yates', () => {
    expect(prr(t)).toBeCloseTo(9.9, 6);
    expect(ror(t)).toBeCloseTo(10.888889, 5);
    const ci = rorCi95(t)!;
    expect(ci.lower).toBeCloseTo(5.503342, 5);
    expect(ci.upper).toBeCloseTo(21.544708, 5);
    expect(chiSquareYates(t)).toBeCloseTo(65.514043, 5);
  });

  it('cas limites : dénominateurs nuls', () => {
    expect(prr({ a: 1, b: 0, c: 0, d: 5 })).toBeUndefined();
    expect(ror({ a: 1, b: 0, c: 2, d: 5 })).toBeUndefined();
    expect(rorCi95({ a: 0, b: 3, c: 2, d: 5 })).toBeUndefined();
    expect(chiSquareYates({ a: 0, b: 0, c: 0, d: 0 })).toBe(0);
  });

  it('PRR et ROR par PT contre la base de fond', () => {
    const mk = (id: number, pt: number) =>
      synthCase(id, {
        receivedAt: '2027-02-01T00:00:00Z',
        pts: [{ ptCode: pt, socCode: 1, meddraVersion: '29.1' }],
      });
    const own = [...Array.from({ length: 4 }, (_, i) => mk(i, PT_A)), mk(10, PT_B)];
    const others = [
      ...Array.from({ length: 2 }, (_, i) => mk(100 + i, PT_A)),
      ...Array.from({ length: 40 }, (_, i) => mk(200 + i, PT_B)),
    ];
    const [a] = computeDetection({
      method: 'disproportionality_prr',
      params: {},
      cases: own,
      background: [...own, ...others],
    });
    // a = 4, b = 1, c = 2, d = 40 → PRR = 0,8 / (2 / 42) = 16,8.
    expect(a).toMatchObject({ ptCode: PT_A, observed: 4, score: 16.8, exceeded: true });
    const rorRes = computeDetection({
      method: 'disproportionality_ror',
      params: {},
      cases: own,
      background: [...own, ...others],
    });
    expect(rorRes[0]).toMatchObject({ ptCode: PT_A, score: 80, exceeded: true });
    expect(rorRes[1]).toMatchObject({ ptCode: PT_B, exceeded: false });
  });
});

describe('M2-12 méthodes de détection', () => {
  const at = '2027-02-01T00:00:00Z';
  const cases = (n: number, pt: number, extra: Record<string, unknown> = {}) =>
    Array.from({ length: n }, (_, i) =>
      synthCase(pt * 100 + i, {
        receivedAt: at,
        pts: [{ ptCode: pt, socCode: 1, meddraVersion: '29.1' }],
        ...extra,
      }),
    );

  it('seuil, variation de taux par exposition, événements désignés, situations particulières', () => {
    expect(
      computeDetection({
        method: 'case_count_threshold',
        params: { threshold: 3 },
        cases: cases(3, PT_A),
      }),
    ).toEqual([{ ptCode: PT_A, observed: 3, exceeded: true }]);
    const rate = computeDetection({
      method: 'interval_rate_change',
      params: { factor: 2, minCases: 3 },
      cases: cases(6, PT_A),
      baseline: cases(2, PT_A),
      exposure: { current: 1000, baseline: 1000 },
    });
    expect(rate[0]).toMatchObject({ observed: 6, expected: 2, score: 3, exceeded: true });
    // Exposition triplée : 6 cas attendus, pas de dépassement.
    expect(
      computeDetection({
        method: 'interval_rate_change',
        params: {},
        cases: cases(6, PT_A),
        baseline: cases(2, PT_A),
        exposure: { current: 3000, baseline: 1000 },
      })[0]?.exceeded,
    ).toBe(false);
    expect(
      computeDetection({
        method: 'designated_medical_event',
        params: { ptCodes: `${PT_B}` },
        cases: [...cases(1, PT_A), ...cases(1, PT_B)],
      }).map((r) => r.exceeded),
    ).toEqual([false, true]);
    expect(
      computeDetection({
        method: 'special_situation_review',
        params: {},
        cases: cases(1, PT_A, { specialSituations: ['overdose'] }),
      })[0],
    ).toMatchObject({ score: 1, exceeded: true });
    expect(
      computeDetection({ method: 'manual_case_review', params: {}, cases: cases(5, PT_A) })[0]
        ?.exceeded,
    ).toBe(false);
  });

  it('les cas annulés ne comptent pas', () => {
    expect(
      computeDetection({
        method: 'case_count_threshold',
        params: {},
        cases: cases(3, PT_A, { nullified: true }),
      }),
    ).toEqual([]);
  });
});

describe('M2-12 règles, exécutions et revue', () => {
  it('PRR refusé tant que l’indicateur est faux ; cadence justifiée', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const err = await t.detection
      .createRule(t.as('pv_head'), {
        substanceId: SYNTH.tapentadol,
        method: 'disproportionality_prr',
        params: {},
        cadenceDays: 30,
        justification: 'SYNTH',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.disproportionality_disabled');
    const noJustif = await t.detection
      .createRule(t.as('pv_head'), {
        method: 'case_count_threshold',
        params: {},
        cadenceDays: 30,
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noJustif) && noJustif.code).toBe('VALIDATION');
  });

  it('exécution journalisée et reproductible, revue PSQ créant un signal', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    addCases(t, 4, '2027-02-10T12:00:00Z', PT_A, SYNTH.tapentadol);
    const rule = await t.detection.createRule(t.as('pv_head'), {
      substanceId: SYNTH.tapentadol,
      method: 'case_count_threshold',
      params: { threshold: 3 },
      cadenceDays: 14,
      justification: 'SYNTH : cadence de 14 j, produit à surveillance renforcée.',
    });
    const [cycle] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_detection_rule',
      id: rule.id as UUID,
    });
    expect(cycle?.rule).toBe('M2_SIGNAL_DETECTION_CYCLE');
    expect(Date.parse(cycle!.dueAt)).toBe(Date.parse('2027-03-15T23:59:59-04:00'));
    const body = { ruleId: rule.id, periodStart: '2027-02-01', periodEnd: '2027-02-28' };
    const r1 = await t.detection.run(t.as('pv_specialist'), body);
    const r2 = await t.detection.run(t.as('pv_specialist'), body);
    expect(r1.inputHash).toBe(r2.inputHash);
    expect(r1.results).toEqual([{ ptCode: PT_A, observed: 4, exceeded: true }]);
    expect(t.core.events.published('safety.detection.completed')).toHaveLength(2);
    // Un dépassement n'est pas un signal (REQ-M2-017) : aucun signal avant la revue.
    expect(await t.store.find('signal')).toHaveLength(0);
    const reviewed = await t.detection.review(t.as('medical_reviewer'), r1.id as UUID, {
      conclusion: 'SYNTH : dépassement à valider comme signal.',
      createSignals: [{ ptCode: PT_A, title: 'SYNTH : somnolence', emergingIssue: false }],
    });
    expect(reviewed.candidatesCreated).toBe(1);
    const [sig] = await t.store.find('signal');
    expect(sig).toMatchObject({ sourceType: 'aggregate_detection', meddraPtCode: PT_A });
    const deadlines = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_detection_rule',
      id: rule.id as UUID,
    });
    expect(deadlines.some((d) => d.status === 'met')).toBe(true);
    const again = await t.detection
      .review(t.as('medical_reviewer'), r1.id as UUID, { conclusion: 'x', createSignals: [] })
      .catch((e: unknown) => e);
    expect(isBiovigilError(again) && again.code).toBe('INVALID_STATE');
  });

  it('tâche de fond : règles « toutes substances » sur les calendriers actifs, cadence échue', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const s = await scheduleFor(t, { firstSale: '2027-02-01' });
    await approveSchedule(t, s.id as UUID);
    addCases(t, 3, '2027-02-20T12:00:00Z', PT_B, SYNTH.methylphenidate, 50);
    await t.detection.createRule(t.as('pv_head'), {
      method: 'case_count_threshold',
      params: { threshold: 2 },
      cadenceDays: 28,
      justification: 'SYNTH : revue mensuelle.',
    });
    const r = await t.jobs.run(t.system(), { job: 'detection_due' });
    expect(r.counts).toEqual({ runs: 1, exceeded: 1 });
    // Rejouée le même jour : la période est déjà couverte.
    expect((await t.jobs.run(t.system(), { job: 'detection_due' })).counts).toEqual({
      runs: 0,
      exceeded: 0,
    });
  });
});
