// M5-31 : indicateurs et tableau de bord (données synthétiques).
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';

describe('M5-31 Indicateurs et tableau de bord', () => {
  it('séries figées ; financiers réservés ; tableau de bord lisible par executive_reader', async () => {
    const t = createM5TestBed('2027-01-15T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.seedReference();
    await t.baselineImport.importScenarioD(ra);
    const { productId } = await t.product({ name: 'Tapentadol', strengths: ['50 mg', '75 mg'] });
    await t.authorizations.fromTemplate(ra, { productId, scenario: 'D' });
    await t.npv.recalculate(ra, { reason: 'Calcul initial SYNTH' });
    const takenAt = new Date('2027-02-01T05:00:00Z');
    await t.core.transactions.run(ra, (tctx) => t.kpis.snapshot(tctx, takenAt));
    const k = await t.kpis.compute(takenAt);
    const get = (c: string) => k.find((x) => x.code === c);
    expect(get('AUTH_IN_REVIEW')?.value).toBe(0);
    expect(get('FEES_COMMITTED_12M')?.financial).toBe(true);
    expect(get('FEES_COMMITTED_12M')!.value).toBeGreaterThan(0);
    expect(get('CP_VARIANCE_DAYS')?.details?.tdah).toBeGreaterThan(0);
    expect(get('NPV_DELTA')?.value).toBeLessThan(0);

    const raSeries = await t.kpis.series(ra, { from: '2027-01-01', to: '2027-12-31' });
    expect(raSeries.series.some((s) => s.kpiCode === 'npv_delta')).toBe(true);
    const exec = t.as('executive_reader');
    const execSeries = await t.kpis.series(exec, { from: '2027-01-01', to: '2027-12-31' });
    expect(execSeries.series.some((s) => s.financial)).toBe(false);

    const dash = await t.kpis.dashboard(exec, { scenario: 'D' });
    expect(dash.matrix).toHaveLength(1);
    const cell = dash.matrix[0]!.cells.find((c) => c.subtype === 'admin_submission_loa');
    expect(cell?.status).toBe('planned');
    expect(dash.kpis.some((x) => x.code.startsWith('NPV'))).toBe(false);
    expect(dash.nextMilestones.length).toBeGreaterThan(0);
  });
});
