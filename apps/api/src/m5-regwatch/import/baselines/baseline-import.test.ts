// M5-29a : import des plans de référence (REQ-M5-027). `timeline.json` de Biomed est absent du
// dépôt : le lecteur est testé sur un fichier **synthétique** de même forme.
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../../test-support/setup.js';

const SYNTH_TIMELINE = JSON.stringify({
  scenarios: {
    B: {
      paliers: [
        { id: 'B06', nom: 'SYNTH palier B06', debut_mois: 4, fin_mois: 16, chemin_critique: true },
        {
          id: 'B15',
          nom: 'SYNTH palier B15',
          debut_mois: 16,
          fin_mois: 24.5,
          fin_optimiste_mois: 22,
          fin_pessimiste_mois: 30,
          depend_de: ['B06'],
        },
        { id: 'B16', nom: 'SYNTH palier B16', fin_mois: 25, depend_de: ['B99'] },
      ],
    },
    Z: { paliers: [] },
  },
});

describe('M5-29a Import des plans de référence', () => {
  it('timeline.json (synthétique) : B15 → 2028-12-15, B06 → 2028-03-31 ; idempotent ; anomalies', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    const r = await t.baselineImport.importTimeline(ra, 'synthetic/timeline.json', SYNTH_TIMELINE);
    expect(r.counts).toEqual({ baselines: 1, milestones: 3 });
    expect([...r.anomalies].sort()).toEqual([
      'B16 : dépendance inconnue B99',
      'scénario ignoré : Z',
    ]);
    const b = (await t.milestones.listBaselines(ra, 'B'))[0]!;
    const ms = await t.milestones.listMilestones(ra, b.id);
    expect(ms.find((m) => m.planCode === 'B15')?.baseEndDate).toBe('2028-12-15');
    expect(ms.find((m) => m.planCode === 'B06')?.baseEndDate).toBe('2028-03-31');
    const again = await t.baselineImport.importTimeline(
      ra,
      'synthetic/timeline.json',
      SYNTH_TIMELINE,
    );
    expect(again).toMatchObject({ skipped: true, created: 0 });
  });

  it('plan D (§5.5) : 25 jalons (17 + 4 + 4), D15 = 2028-05-31, vagues et portes', async () => {
    const t = createM5TestBed();
    const ra = t.as('regulatory_affairs');
    const r = await t.baselineImport.importScenarioD(ra);
    expect(r.counts).toEqual({ baselines: 1, milestones: 25 });
    const b = (await t.milestones.listBaselines(ra, 'D'))[0]!;
    const ms = await t.milestones.listMilestones(ra, b.id);
    expect(ms).toHaveLength(25);
    expect(ms.filter((m) => m.kind === 'gate')).toHaveLength(4);
    const d15 = ms.find((m) => m.planCode === 'D15')!;
    expect(d15.baseEndDate).toBe('2028-05-31');
    expect(d15.wave).toBe('tdah');
    // Prévision initiale R2 (M22) au plus tôt.
    expect(d15.forecastEndDate! >= '2028-09-30').toBe(true);
    expect((await t.baselineImport.importScenarioD(ra)).skipped).toBe(true);
  });
});
