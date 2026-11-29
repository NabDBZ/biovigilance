// M3-04 : créneaux du NCBI pour les gros travaux PubMed (REQ-M3-020).
import { describe, expect, it } from 'vitest';
import { isNcbiOffPeak } from '../src/m3/pubmed/off-peak.js';

describe('M3-04 heures creuses du NCBI (REQ-M3-020)', () => {
  it('02 h HE en semaine, fin de semaine : oui ; 10 h HE en semaine : non', () => {
    expect(isNcbiOffPeak(new Date('2027-01-13T07:00:00Z'))).toBe(true); // mer. 02 h HE
    expect(isNcbiOffPeak(new Date('2027-01-13T15:00:00Z'))).toBe(false); // mer. 10 h HE
    expect(isNcbiOffPeak(new Date('2027-01-14T02:30:00Z'))).toBe(true); // mer. 21 h 30 HE
    expect(isNcbiOffPeak(new Date('2027-01-16T17:00:00Z'))).toBe(true); // sam. 12 h HE
    expect(isNcbiOffPeak(new Date('2027-07-14T09:30:00Z'))).toBe(false); // mer. 05 h 30 HAE
  });
});
