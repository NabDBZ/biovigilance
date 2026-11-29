// M4-12 : calcul de la couverture et des signaux de pénurie (M4 §11.3) sur un jeu de référence
// calculé à la main. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { addWeeks, computeCoverage } from './forecast.js';
import { mondayOf } from './forecast.service.js';

describe('prévision des pénuries (REQ-M4-021, REQ-M4-022)', () => {
  it('moyenne mobile de 13 semaines : 1 000 u. en stock, 100 u./sem. → rupture la 11e semaine', () => {
    const r = computeCoverage({
      weekStart: '2027-01-04',
      available: 1000,
      sales13Weeks: 1300,
      demandByWeek: {},
      receiptsByWeek: {},
      backordered: 0,
    });
    expect(r.weeklyDemand).toBe(100);
    // S(10) = 0 (pas sous 0) ; S(11) = −100 → rupture la semaine 11 (2027-03-15).
    expect(r.projectedStockoutDate).toBe(addWeeks('2027-01-04', 10));
    expect(r.projectedStockoutDate).toBe('2027-03-15');
    expect(r.weeksOfCover).toBe(10);
    expect(r.signal).toBe(true);
  });

  it('réceptions planifiées et prévision de demande ; commandes en souffrance en 1re semaine', () => {
    const r = computeCoverage({
      weekStart: '2027-01-04',
      available: 300,
      sales13Weeks: 0,
      demandByWeek: { '2027-01-04': 100, '2027-01-11': 100, '2027-01-18': 100 },
      receiptsByWeek: { '2027-01-18': 50 },
      backordered: 20,
      horizonWeeks: 26,
    });
    // S1 = 300 − 120 = 180 ; S2 = 80 ; S3 = 80 + 50 − 100 = 30 ; S4 = 30 − 0 = 30 (aucune demande).
    expect(r.projection.slice(0, 4).map((p) => p.balance)).toEqual([180, 80, 30, 30]);
    expect(r.projectedStockoutDate).toBeNull();
    expect(r.signal).toBe(false);
  });

  it('rupture au-delà de 26 semaines : pas de signal ; stock de sécurité', () => {
    const far = computeCoverage({
      weekStart: '2027-01-04',
      available: 3000,
      sales13Weeks: 1300,
      demandByWeek: {},
      receiptsByWeek: {},
      backordered: 0,
    });
    expect(far.projectedStockoutDate).toBe(addWeeks('2027-01-04', 30));
    expect(far.signal).toBe(false);
    const safety = computeCoverage({
      weekStart: '2027-01-04',
      available: 1000,
      sales13Weeks: 1300,
      demandByWeek: {},
      receiptsByWeek: {},
      backordered: 0,
      safetyStock: 250,
    });
    expect(safety.projectedStockoutDate).toBe('2027-02-22');
    expect(safety.weeksOfCover).toBe(7.5);
  });

  it('lundi de la semaine', () => {
    expect(mondayOf('2027-01-10')).toBe('2027-01-04');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
  });
});
