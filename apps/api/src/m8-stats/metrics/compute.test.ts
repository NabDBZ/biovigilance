// REQ-M8-004 REQ-M8-012 REQ-M8-011 REQ-M8-007 REQ-M8-008 : moteur pur des indicateurs, jeu fixe.
import { M8_METRIC_CATALOGUE, m8ExprSchema, type M8Fact } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { compute } from './compute.js';
import { loadKpiFixture } from './fixture.js';
import { buckets } from './intervals.js';

const fx = loadKpiFixture();
const run = (expr: Parameters<typeof compute>[0]['expr'], facts: readonly M8Fact[] = fx.facts) =>
  compute({ expr, facts, from: fx.period.from, to: fx.period.to, asOf: fx.period.asOf });

describe('REQ-M8-004 chaque indicateur est testé sur le jeu fixe (valeur attendue)', () => {
  it('le jeu fixe est celui du catalogue', () => {
    expect(fx.ref).toBe('packages/db/seed/m8/fixture-kpi@1');
    expect(fx.period).toEqual({
      from: '2027-01-01',
      to: '2027-02-28',
      asOf: '2027-03-01T05:00:00.000Z',
    });
  });

  for (const def of M8_METRIC_CATALOGUE) {
    it(`${def.code} v${def.version} : valeurs attendues`, () => {
      expect(m8ExprSchema.safeParse(def.expr).success).toBe(true);
      const res = run(def.expr);
      const got = Object.fromEntries(res.series.map((s) => [s.key, s.cells.map((c) => c.value)]));
      expect(Object.keys(got).sort()).toEqual(Object.keys(def.fixture.expected).sort());
      for (const [key, expected] of Object.entries(def.fixture.expected)) {
        const actual = got[key]!;
        expect(actual).toHaveLength(expected.length);
        expected.forEach((e, i) => {
          if (e === null) expect(actual[i], `${key}[${i}]`).toBeNull();
          else expect(actual[i], `${key}[${i}]`).toBeCloseTo(e, 5);
        });
      }
    });
  }
});

describe('REQ-M8-012 reproductibilité', () => {
  it('mêmes faits et même asOf : même valeur, quel que soit l’ordre des faits', () => {
    for (const def of M8_METRIC_CATALOGUE) {
      const a = run(def.expr);
      const b = run(def.expr, [...fx.facts].reverse());
      expect(b, def.code).toEqual(a);
    }
  });

  it('un fait postérieur à asOf (événement) ou une lecture postérieure est ignoré', () => {
    const late: M8Fact[] = [
      { kind: 'state.signal', at: '2027-03-15', dims: { validated: true }, count: 1, until: null },
      {
        kind: 'm4.sales',
        at: '2027-01-01',
        dims: { month: '2027-01' },
        count: 1,
        sum: 999_999,
        pulledDay: '2027-03-02',
      },
    ];
    const sales = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-034')!;
    const signals = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-010')!;
    expect(run(sales.expr, [...fx.facts, ...late])).toEqual(run(sales.expr));
    expect(run(signals.expr, [...fx.facts, ...late])).toEqual(run(signals.expr));
    // Avec un asOf postérieur, la nouvelle lecture devient la dernière.
    const later = compute({
      expr: sales.expr,
      facts: [...fx.facts, ...late],
      from: fx.period.from,
      to: fx.period.to,
      asOf: '2027-03-03T05:00:00.000Z',
    });
    expect(later.series.find((s) => s.key === 'units_sold')!.cells[0]!.value).toBe(999_999);
  });
});

describe('REQ-M8-011 non disponible plutôt qu’un chiffre estimé', () => {
  const rate = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-007')!;
  it('exposition non validée ou ne couvrant pas l’intervalle : null', () => {
    const noValidated = fx.facts.filter(
      (f) => !(f.kind === 'm2.exposure' && f.dims['validated'] === true),
    );
    expect(run(rate.expr, noValidated).series[0]!.cells.map((c) => c.value)).toEqual([null, null]);
    // Jeu qui ne couvre que janvier : février non disponible.
    const short = fx.facts.map((f) =>
      f.kind === 'm2.exposure' && f.dims['validated'] === true
        ? { ...f, until: '2027-01-31', dims: { ...f.dims, periodEnd: '2027-01-31' } }
        : f,
    );
    const v = run(rate.expr, short).series[0]!.cells.map((c) => c.value);
    expect(v[0]).not.toBeNull();
    expect(v[1]).toBeNull();
  });

  it('la part du segment générique est toujours non disponible', () => {
    const m = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-034')!;
    const s = run(m.expr).series.find((x) => x.key === 'generic_share')!;
    expect(s.cells.map((c) => c.value)).toEqual([null, null]);
  });

  it('taux sans vente : non disponible (jamais une division par zéro)', () => {
    const r = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-006')!;
    const none = fx.facts.filter((f) => f.kind !== 'm4.sales');
    expect(run(r.expr, none).series[0]!.cells.map((c) => c.value)).toEqual([null, null]);
  });
});

describe('REQ-M8-007 délais par règle : uniquement met/missed ; internes à part', () => {
  it('une échéance ouverte ou levée n’entre pas dans le dénominateur', () => {
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-050')!;
    const extra: M8Fact[] = ['open', 'waived', 'superseded'].map((status) => ({
      kind: 'm0.deadlines',
      at: '2027-01-14',
      dims: {
        ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
        status,
        late: false,
        internal: false,
        transmission: true,
      },
      count: 1,
      pulledDay: '2027-02-28',
    }));
    expect(run(def.expr, [...fx.facts, ...extra])).toEqual(run(def.expr));
  });
});

describe('REQ-M8-008 veille bibliographique : exécutions réalisées / attendues', () => {
  it('une stratégie retirée ne compte pas ; le ratio vient de la fréquence', () => {
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-043')!;
    const s = Object.fromEntries(
      run(def.expr).series.map((x) => [x.key, x.cells.map((c) => c.value)]),
    );
    expect(s['expected']).toEqual([6, 6]);
    expect(s['executed']).toEqual([6, 5]);
  });
});

describe('intervalles', () => {
  it('mois, trimestre, semaine et année ; premier et dernier tronqués', () => {
    expect(buckets('2027-01-15', '2027-03-10', 'month')).toEqual([
      { bucket: '2027-01', from: '2027-01-15', to: '2027-01-31' },
      { bucket: '2027-02', from: '2027-02-01', to: '2027-02-28' },
      { bucket: '2027-03', from: '2027-03-01', to: '2027-03-10' },
    ]);
    expect(buckets('2027-01-01', '2027-06-30', 'quarter').map((b) => b.bucket)).toEqual([
      '2027-Q1',
      '2027-Q2',
    ]);
    expect(buckets('2027-01-01', '2027-01-20', 'week').map((b) => b.bucket)).toEqual([
      '2026-W53',
      '2027-W01',
      '2027-W02',
      '2027-W03',
    ]);
    expect(buckets('2026-11-01', '2027-02-01', 'year').map((b) => b.bucket)).toEqual([
      '2026',
      '2027',
    ]);
  });

  it('opérations élémentaires : médiane pondérée, maximum, rapport nul', () => {
    const facts: M8Fact[] = [
      { kind: 'x.a', at: '2027-01-02', dims: { n: 1 }, count: 2 },
      { kind: 'x.a', at: '2027-01-03', dims: { n: 9 }, count: 1 },
    ];
    const r = (expr: never) =>
      compute({ expr, facts, from: '2027-01-01', to: '2027-01-31', asOf: '2027-02-01T12:00:00Z' })
        .series[0]!.cells[0]!;
    expect(r({ op: 'median', fact: 'x.a', measure: 'n' } as never).value).toBe(1);
    expect(r({ op: 'max', fact: 'x.a', measure: 'n' } as never).value).toBe(9);
    expect(
      r({
        op: 'ratio',
        num: { op: 'sum', fact: 'x.a' },
        den: { op: 'sum', fact: 'x.zero' },
      } as never).value,
    ).toBeNull();
  });
});
