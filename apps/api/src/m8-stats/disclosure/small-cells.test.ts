// REQ-M8-002 : petits nombres, masquage primaire et complémentaire, périmètre prudent.
import { M8_METRIC_CATALOGUE } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { compute, type ComputedSeries } from '../metrics/compute.js';
import { loadKpiFixture } from '../metrics/fixture.js';
import {
  additiveFamilyOf,
  discloseSeries,
  hasSuppressed,
  normalizeThreshold,
  SMALL_CELL_DEFAULTS,
  smallCellApplies,
} from './small-cells.js';

const S = SMALL_CELL_DEFAULTS;
const series = (rows: Record<string, (number | null)[]>): ComputedSeries[] =>
  Object.entries(rows).map(([key, vals]) => ({ key, cells: vals.map((value) => ({ value })) }));
const values = (out: ReturnType<typeof discloseSeries>) =>
  Object.fromEntries(out.map((s) => [s.key, s.cells.map((c) => c.value)]));

describe('REQ-M8-002 masquage primaire', () => {
  it('valeurs de 1 à seuil − 1 masquées « < 5 » ; zéro et 5 ou plus affichés', () => {
    const out = discloseSeries(series({ value: [0, 1, 4, 5, 12] }), 'count', S, true);
    expect(values(out)).toEqual({ value: [0, null, null, 5, 12] });
    expect(out[0]!.cells.map((c) => c.display)).toEqual([
      undefined,
      '< 5',
      '< 5',
      undefined,
      undefined,
    ]);
    expect(out[0]!.cells.map((c) => c.suppressed)).toEqual([false, true, true, false, false]);
  });

  it('sans application (usage interne) : aucune cellule masquée', () => {
    const out = discloseSeries(series({ value: [1, 2, 3] }), 'count', S, false);
    expect(values(out)).toEqual({ value: [1, 2, 3] });
    expect(out.some(hasSuppressed)).toBe(false);
  });

  it('seuil paramétrable ; valeur invalide : seuil prudent de 5', () => {
    const out = discloseSeries(series({ value: [1, 2, 3] }), 'count', { ...S, threshold: 3 }, true);
    expect(values(out)).toEqual({ value: [null, null, 3] });
    expect(out[0]!.cells[0]!.display).toBe('< 3');
    for (const bad of [0, 1, -3, 2.5, NaN, '5', undefined, null])
      expect(normalizeThreshold(bad)).toBe(5);
    expect(normalizeThreshold(10)).toBe(10);
  });

  it('rapport et taux : masqués si numérateur ou dénominateur est petit ; durées non masquées', () => {
    const ratio: ComputedSeries[] = [
      {
        key: 'value',
        cells: [
          { value: 0.5, numerator: 2, denominator: 4 },
          { value: 0.9, numerator: 9, denominator: 10 },
          { value: 1, numerator: 8, denominator: 3 },
        ],
      },
    ];
    const out = discloseSeries(ratio, 'ratio', S, true);
    expect(values(out)).toEqual({ value: [null, 0.9, null] });
    expect(out[0]!.cells[0]).not.toHaveProperty('numerator');
    expect(values(discloseSeries(series({ value: [1, 2] }), 'days', S, true))).toEqual({
      value: [1, 2],
    });
    expect(values(discloseSeries(series({ value: [1, 2] }), 'cad', S, true))).toEqual({
      value: [1, 2],
    });
  });
});

describe('REQ-M8-002 masquage complémentaire', () => {
  const family = () => 'all';

  it('une cellule masquée seule dans une ventilation entraîne la plus petite cellule positive', () => {
    // 3 cas graves en janvier (comme le scénario de la spec) et 10 non graves.
    const out = discloseSeries(
      series({ serious: [3, 20], non_serious: [10, 30] }),
      'count',
      S,
      true,
      { familyOf: family },
    );
    expect(values(out)).toEqual({ serious: [null, 20], non_serious: [null, 30] });
    expect(out[1]!.cells[0]).toMatchObject({ suppressed: true, display: '< 5' });
  });

  it('deux cellules masquées dans le même groupe : rien de plus', () => {
    const out = discloseSeries(series({ a: [1, 20], b: [2, 30], c: [40, 50] }), 'count', S, true, {
      familyOf: family,
    });
    expect(values(out)).toEqual({ a: [null, 20], b: [null, 30], c: [40, 50] });
  });

  it('les zéros ne servent pas de cellule complémentaire', () => {
    const out = discloseSeries(series({ a: [3], b: [0], c: [7] }), 'count', S, true, {
      familyOf: family,
    });
    expect(values(out)).toEqual({ a: [null], b: [0], c: [null] });
  });

  it('sans famille additive : pas de masquage complémentaire (série temporelle simple)', () => {
    const out = discloseSeries(series({ value: [3, 10, 20] }), 'count', S, true);
    expect(values(out)).toEqual({ value: [null, 10, 20] });
  });

  it('avec total de période affiché : masquage complémentaire par ligne', () => {
    const out = discloseSeries(series({ value: [3, 10, 20] }), 'count', S, true, {
      periodTotals: true,
    });
    expect(values(out)).toEqual({ value: [null, null, 20] });
  });

  it('propage jusqu’à stabilité (matrice 2 × 2)', () => {
    const out = discloseSeries(series({ a: [3, 10], b: [8, 12] }), 'count', S, true, {
      familyOf: family,
      periodTotals: true,
    });
    expect(values(out)).toEqual({ a: [null, null], b: [null, null] });
  });

  it('familles additives du catalogue : ventilations seulement', () => {
    const expr = (code: string) => M8_METRIC_CATALOGUE.find((d) => d.code === code)!.expr;
    expect(additiveFamilyOf(expr('KPI-M8-002'))('serious')).toBe('all');
    const f4 = additiveFamilyOf(expr('KPI-M8-004'));
    expect(f4('source:spontaneous')).toBe('source');
    expect(f4('country:CA')).toBe('country');
    expect(additiveFamilyOf(expr('KPI-M8-010'))('closed')).toBeNull();
    expect(additiveFamilyOf(expr('KPI-M8-001'))('value')).toBeNull();
  });

  it('sur le jeu fixe : KPI-M8-002 masqué pour une audience externe', () => {
    const fx = loadKpiFixture();
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-002')!;
    const res = compute({
      expr: def.expr,
      facts: fx.facts,
      from: fx.period.from,
      to: fx.period.to,
      asOf: fx.period.asOf,
    });
    const out = discloseSeries(res.series, def.unit, S, true, {
      familyOf: additiveFamilyOf(def.expr),
    });
    // Valeurs 3, 1 / 1, 1 : toutes sous le seuil ou voisines d'une cellule masquée.
    for (const s of out) for (const c of s.cells) expect(c.suppressed).toBe(true);
  });
});

describe('REQ-M8-002 périmètre (QO-M8-01, valeurs prudentes)', () => {
  it('externe et comité : toujours ; direction : oui par défaut ; interne : non par défaut', () => {
    expect(smallCellApplies({ audience: 'external' }, S)).toBe(true);
    expect(smallCellApplies({ committee: true }, S)).toBe(true);
    expect(smallCellApplies({ executive: true }, S)).toBe(true);
    expect(smallCellApplies({ audience: 'internal' }, S)).toBe(false);
    expect(smallCellApplies({}, S)).toBe(false);
  });

  it('les indicateurs de configuration modifient le périmètre', () => {
    expect(smallCellApplies({ executive: true }, { ...S, applyToExecutive: false })).toBe(false);
    expect(smallCellApplies({ audience: 'internal' }, { ...S, applyToInternal: true })).toBe(true);
    // Une audience externe reste masquée quel que soit le réglage interne.
    expect(
      smallCellApplies(
        { audience: 'external' },
        { ...S, applyToInternal: false, applyToExecutive: false },
      ),
    ).toBe(true);
  });
});
