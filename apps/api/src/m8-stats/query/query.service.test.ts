// REQ-M8-002 REQ-M8-003 REQ-M8-006 REQ-M8-007 REQ-M8-012 : API de requêtes (séries, tableaux, détail).
import {
  m8DashboardViewSchema,
  m8MetricListSchema,
  m8MetricSeriesSchema,
} from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { createM8TestBed } from '../test-support/setup.js';

const F = { from: '2027-01-01', to: '2027-02-28', asOf: '2027-03-01T05:00:00.000Z' };

describe('M8-07 API de requêtes', () => {
  it('GET /metrics : toutes les définitions « proposées » avec formule, source, période et exclusions', async () => {
    const t = createM8TestBed();
    const res = await t.query.metrics(t.as('qa'));
    expect(m8MetricListSchema.safeParse(res).success).toBe(true);
    expect(res.items).toHaveLength(32);
    expect(res.items.every((d) => d.status === 'draft')).toBe(true);
    expect(res.items[0]).toMatchObject({ code: 'KPI-M8-001', version: 1 });
  });

  it('REQ-M8-004 GET /metrics/:code/series : valeur attendue du jeu fixe, comparaison de périodes', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const res = await t.query.series(qa, 'KPI-M8-001', {
      ...F,
      compareFrom: '2026-11-01',
      compareTo: '2026-12-31',
    });
    expect(m8MetricSeriesSchema.safeParse(res).success).toBe(true);
    expect(res.series[0]!.points.map((p) => p.value)).toEqual([4, 2]);
    expect(res.comparison![0]!.points.map((p) => p.value)).toEqual([0, 0]);
    expect(res.asOf).toBe(F.asOf);
    expect(res.smallCell).toEqual({ threshold: 5, applied: false });
    expect(res.definition).toMatchObject({ code: 'KPI-M8-001', status: 'draft' });
  });

  it('REQ-M8-012 : même asOf, même réponse ; un asOf futur est borné à maintenant', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const a = await t.query.series(qa, 'KPI-M8-050', F);
    expect(await t.query.series(qa, 'KPI-M8-050', F)).toEqual(a);
    const future = await t.query.series(qa, 'KPI-M8-050', { ...F, asOf: '2099-01-01T00:00:00Z' });
    expect(future.asOf).toBe(t.clock.now().toISOString());
  });

  it('REQ-M8-007 : respect des délais par règle (statuts met et missed seulement)', async () => {
    const t = createM8TestBed();
    const res = await t.query.series(t.as('qa'), 'KPI-M8-050', F);
    const get = (k: string) => res.series.find((s) => s.key === k)!.points.map((p) => p.value);
    expect(get('regulatory:M1_HC_SERIOUS_DOMESTIC_ADR_15D')).toEqual([0.5, 1]);
    expect(get('regulatory:M4_RECALL_HC_INITIAL_24H')).toEqual([null, 1]);
    expect(get('internal')).toEqual([0.5, null]);
  });

  it('filtre applicable (présentation) et filtre ignoré (dimension non déclarée)', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const withFilter = await t.query.series(qa, 'KPI-M8-001', {
      ...F,
      presentationId: '01900000-0000-7000-8000-0000000000aa',
    });
    expect(withFilter.ignoredFilters).toEqual([]);
    expect(withFilter.series[0]!.points.map((p) => p.value)).toEqual([0, 0]);
    const ignored = await t.query.series(qa, 'KPI-M8-050', {
      ...F,
      productId: '01900000-0000-7000-8000-0000000000aa',
    });
    expect(ignored.ignoredFilters).toEqual(['productId']);
    expect(ignored.series.length).toBeGreaterThan(0);
  });

  it('REQ-M8-002 : executive_reader voit les petits nombres masqués (< 5), pas le qa', async () => {
    const t = createM8TestBed();
    const exec = await t.query.series(t.as('executive_reader'), 'KPI-M8-002', F);
    expect(exec.smallCell).toEqual({ threshold: 5, applied: true });
    for (const s of exec.series)
      for (const p of s.points)
        expect(p).toMatchObject({ value: null, suppressed: true, display: '< 5' });
    expect(exec.suppressed.every(Boolean)).toBe(true);
    const qa = await t.query.series(t.as('qa'), 'KPI-M8-002', F);
    expect(qa.series[0]!.points.map((p) => p.suppressed)).toEqual([false, false]);
  });

  it('GET /dashboards/* : sections E1, E2 (études « non disponible », QO-M8-02), E3', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const products = await t.query.dashboard(qa, 'products', F);
    expect(m8DashboardViewSchema.safeParse(products).success).toBe(true);
    expect(products.sections.map((s) => s.section)).toEqual(['e1a', 'e1b', 'e1c', 'e1d', 'e1e']);
    expect(products.references).toEqual([
      { module: 'm5', href: '/homologation/reports', labelKey: 'm8.references.m5_monthly_report' },
    ]);
    const protocols = await t.query.dashboard(qa, 'protocols', F);
    const studies = protocols.sections.find((s) => s.section === 'e2c_studies')!;
    expect(studies).toMatchObject({
      metrics: [],
      unavailableReasonKey: 'm8.unavailable.post_market_studies',
    });
    const compliance = await t.query.dashboard(qa, 'compliance', F);
    expect(compliance.sections.map((s) => s.section)).toEqual(['e3']);
  });

  it('REQ-M8-006 : passage au détail = lien seulement ; refusé à executive_reader', async () => {
    const t = createM8TestBed();
    const link = await t.query.drilldown(t.as('qa'), 'KPI-M8-001', { from: F.from, to: F.to });
    expect(link).toEqual({ module: 'm1', href: '/cases?from=2027-01-01&to=2027-02-28' });
    await expect(
      t.query.drilldown(t.as('executive_reader'), 'KPI-M8-001', { from: F.from, to: F.to }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      t.query.drilldown(t.as('qa'), 'KPI-M8-006', { from: F.from, to: F.to }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      t.query.drilldown(t.as('privacy_officer'), 'KPI-M8-001', { from: F.from, to: F.to }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('erreurs : indicateur inconnu, filtres invalides, rôle sans permission', async () => {
    const t = createM8TestBed();
    await expect(t.query.series(t.as('qa'), 'KPI-M8-999', F)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      t.query.series(t.as('qa'), 'KPI-M8-001', { from: '2027-02-01', to: '2027-01-01' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(t.query.series(t.as('employee'), 'KPI-M8-001', F)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
