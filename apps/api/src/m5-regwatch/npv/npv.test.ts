// M5-30 : moteur de VAN (spec §3.6) sur des valeurs **synthétiques calculées à la main**, et
// recalcul après le glissement d'un jalon (P6). Les valeurs de contrôle de Biomed
// (`roi2/model_d.json`) ne sont pas dans le dépôt : elles sont à importer (test en attente).
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';
import { ModelDEngine, ramp, roundHalfEven, type NpvScenarioParams } from './engine.js';

const ZERO: NpvScenarioParams = {
  share_f: 1,
  supply: 0,
  selling: 0,
  fixed: 0,
  upfront: 0,
  platform: {},
  dev: {},
  erosion: 0,
  price_f: 1,
  disc: 0.1,
  fixed_start: 2028,
};
/** Σ_{y=a}^{b} 1,1^-(y + 0,5) (actualisation en milieu d'année). */
const annuity = (a: number, b: number) => {
  let s = 0;
  for (let y = a; y <= b; y++) s += 1 / 1.1 ** (y + 0.5);
  return s;
};
const engine = new ModelDEngine();
// Lancement au mois −29 : k ≥ 30 sur tout l'horizon, rampe = 1 ; érosion nulle.
const FLAT = (rev: number) => [{ key: 'SYN', revMaturity: rev, launchMonth: -29 }];

describe('M5-30 Moteur de VAN (synthétique)', () => {
  it('rampe (0 ; 0), (12 ; 2/3), (18 ; 0,85), (30 ; 1)', () => {
    expect(ramp(-1)).toBe(0);
    expect(ramp(0)).toBe(0);
    expect(ramp(6)).toBeCloseTo(1 / 3, 12);
    expect(ramp(12)).toBeCloseTo(2 / 3, 12);
    expect(ramp(15)).toBeCloseTo((2 / 3 + 0.85) / 2, 12);
    expect(ramp(24)).toBeCloseTo(0.925, 12);
    expect(ramp(40)).toBe(1);
  });

  it('arrondi au demi pair (Python) : −7,25 → −7,2 ; 0,25 → 0,2 ; 22,95 non concerné', () => {
    expect(roundHalfEven(-7.25, 1)).toBe(-7.2);
    expect(roundHalfEven(0.25, 1)).toBe(0.2);
    expect(roundHalfEven(0.75, 1)).toBe(0.8);
    expect(roundHalfEven(1.26, 1)).toBe(1.3);
  });

  it('revenu constant 12 M$/an, sans coûts : VAN = 12 × Σ 1,1^-(y+0,5) ≈ 77,33', () => {
    const r = engine.run(FLAT(12), ZERO);
    expect(r.rows).toHaveLength(10);
    expect(r.rows[0]?.revenue).toBeCloseTo(12, 9);
    expect(r.npv).toBeCloseTo(12 * annuity(0, 9), 9);
    expect(roundHalfEven(r.npv, 2)).toBe(77.33);
    expect(r.trough).toBe(0);
    expect(r.paybackYear).toBe(2029);
  });

  it('coûts, frais fixes dès 2028, investissement de 1re année, creux et récupération', () => {
    const p: NpvScenarioParams = {
      ...ZERO,
      supply: 0.4,
      selling: 0.2,
      fixed: 1,
      upfront: 1.5,
      platform: { 2027: 20 },
    };
    const r = engine.run(FLAT(10), p);
    // 2027 : 10 − 4 − 2 − 0 − (20 + 1,5) = −17,5 ; ensuite 10 − 4 − 2 − 1 = 3 par an.
    expect(r.rows[0]?.flow).toBeCloseTo(-17.5, 9);
    expect(r.rows[1]?.flow).toBeCloseTo(3, 9);
    expect(r.ebitdaByYear[2033]).toBeCloseTo(3, 9);
    expect(r.trough).toBeCloseTo(-17.5, 9);
    // Cumul : −17,5 + 3n > 0 pour n = 6 → 2033.
    expect(r.paybackYear).toBe(2033);
    expect(r.npv).toBeCloseTo(-17.5 / 1.1 ** 0.5 + 3 * annuity(1, 9), 9);
  });

  it('érosion comptée depuis le lancement : à k = 54 le niveau mensuel vaut rev/12', () => {
    const r = engine.run([{ key: 'SYN', revMaturity: 12, launchMonth: -53 }], {
      ...ZERO,
      erosion: 0.5,
    });
    // Mois M = 1 → k = 54 → facteur (0,5)^0 = 1 → 1 M$ ; mois 2 → (0,5)^(1/12).
    const jan = 1;
    const rest = Array.from({ length: 11 }, (_, i) => 0.5 ** ((i + 1) / 12)).reduce(
      (a, b) => a + b,
      0,
    );
    expect(r.rows[0]?.revenue).toBeCloseTo(jan + rest, 9);
  });

  it('un retard de lancement réduit la VAN', () => {
    const p = { ...ZERO, erosion: 0.035 };
    const a = engine.run([{ key: 'SYN', revMaturity: 10, launchMonth: 18 }], p).npv;
    const b = engine.run([{ key: 'SYN', revMaturity: 10, launchMonth: 24 }], p).npv;
    expect(b).toBeLessThan(a);
  });

  it.todo(
    'valeurs de contrôle de Biomed (model_d.json : base 22,9 ; prudent −1,2 ; +6 mois 19,4) — à importer',
  );
});

describe('M5-30 Recalcul de la VAN après glissement (P6)', () => {
  it('D15 glisse de 6 mois : lancements TDAH +6, exécution enregistrée, écart négatif, alerte npv_delta', async () => {
    const t = createM5TestBed('2027-02-01T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    const { baseline } = await t.milestones.importPlan(ra, {
      scenario: 'D',
      name: 'SYNTH — plan D réduit',
      day0: '2026-12-01',
      milestones: [
        {
          planCode: 'D13',
          name: 'Inscription',
          endMonth: 15,
          critical: true,
          sourceRef: 'synthetic',
        },
        {
          planCode: 'D15',
          name: '1re expédition TDAH',
          endMonth: 18,
          critical: true,
          wave: 'tdah',
          dependsOn: [{ planCode: 'D13' }],
          sourceRef: 'synthetic',
        },
      ],
    });
    const d15 = (await t.milestones.listMilestones(ra, baseline.id)).find(
      (m) => m.planCode === 'D15',
    )!;
    expect(d15.baseEndDate).toBe('2028-05-31');
    await t.milestones.patch(ra, d15.id, { forecastEndDate: '2028-11-30', reason: 'Retard SYNTH' });
    const runs = await t.npv.listRuns(ra);
    const run = runs.find((r) => !r.isReference)!;
    expect(run.triggerMilestoneId).toBe(d15.id);
    expect(run.deltaVsReference).toBeLessThan(0);
    const detail = await t.npv.getRun(ra, run.id);
    expect(detail.outputs.synthetic).toBe(true);
    expect(detail.outputs.engineValidated).toBe(false);
    const stored = (await t.store.npvRuns.get(run.id))!;
    const inputs = stored.inputs as {
      products: { key: string; wave: string; launchMonth: number }[];
    };
    expect(inputs.products.filter((p) => p.wave === 'tdah').map((p) => p.launchMonth)).toEqual([
      24, 24,
    ]);
    expect((await t.store.alerts.list({ type: 'npv_delta' })).length).toBe(1);
    // executive_reader ne lit pas la VAN détaillée ; ne recalcule pas.
    await expect(t.npv.listRuns(t.as('executive_reader'))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      t.npv.recalculate(t.as('executive_reader'), { reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
