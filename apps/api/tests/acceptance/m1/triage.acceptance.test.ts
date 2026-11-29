// Tests d'acceptation M1 (spec §13) — triage et déclarabilité (lot M1-21).
// Titres identiques à `triage.feature`. Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import {
  SYNTH_TERMS,
  activeRsi,
  caseWithSections,
  confirmTriage,
  fullSections,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const caseRef = (id: string) => ({ module: 'm1' as const, type: 'icsr_case', id: id as never });

describe('Fonctionnalité: Triage et déclarabilité', () => {
  it('@REQ-M1-003 @REQ-M1-004 Scénario: Cas étranger grave mais prévu', async () => {
    const t = createM1TestBed();
    // Étant donné un cas survenu aux "US" avec une réaction grave dont le PT figure dans la
    // monographie canadienne en vigueur
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    const st = await caseWithSections(t, fullSections({ occurrenceCountry: 'US' }));
    await toTriage(t, st.case.id);
    // Quand le médecin évaluateur confirme le triage
    const r = await confirmTriage(t, st.case.id);
    // Alors aucune échéance Santé Canada n'est créée
    expect(await t.platform.deadlines.listForEntity(caseRef(st.case.id))).toEqual([]);
    // Et la décision "non déclarable" est enregistrée avec sa justification
    const hc = r.decisions.find((d) => d.destination === 'HC_CV');
    expect(hc).toMatchObject({ required: false, rationale: 'foreign_serious_expected' });
  });

  it('@REQ-M1-003 @REQ-M1-011 Scénario: Cas étranger d’une autorité étrangère, marque non identifiable', async () => {
    const t = createM1TestBed();
    // Étant donné un cas grave et imprévu provenant d'une base étrangère, avec l'ingrédient
    // "méthylphénidate" et une marque inconnue
    const sections = fullSections({ occurrenceCountry: 'US' });
    sections.products = [
      {
        seq: 1,
        role: 'suspect',
        isBiomedProduct: true,
        nameAsReported: 'méthylphénidate (marque inconnue)',
        substances: [{ name: 'méthylphénidate' }],
      },
    ];
    sections.reactions = [
      {
        seq: 1,
        verbatim: 'SYNTH hépatite',
        verbatimLanguage: 'eng',
        term: SYNTH_TERMS.hepatitis,
        seriousHospital: true,
        seriousnessSource: 'reporter',
        country: 'US',
      },
    ];
    const st = await caseWithSections(t, sections, { channel: 'regulatory_foreign' });
    await toTriage(t, st.case.id);
    // Quand le médecin évaluateur ne peut pas exclure le produit Biomed
    const r = await confirmTriage(t, st.case.id, { brandUnidentified: true });
    // Alors le cas est déclarable selon "M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D"
    expect(r.ruleCodes).toEqual(['M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D']);
    // Et le récit mentionne que la marque n'a pas pu être identifiée
    expect((await t.cases.state(st.case.id)).sections.narrative?.narrativeEn).toMatch(
      /brand .* could not be identified/,
    );
  });

  it('@REQ-M1-025 Scénario: Manque d’efficacité inhabituel au Canada', async () => {
    const t = createM1TestBed();
    // Étant donné un cas canadien non grave avec l'indicateur "lack_of_efficacy" jugé inhabituel
    const sections = fullSections();
    sections.reactions = [
      {
        seq: 1,
        verbatim: 'SYNTH médicament inefficace',
        verbatimLanguage: 'fre',
        term: SYNTH_TERMS.drugIneffective,
        seriousnessSource: 'reporter',
        country: 'CA',
      },
    ];
    const st = await caseWithSections(t, sections, { specialSituations: ['lack_of_efficacy'] });
    await toTriage(t, st.case.id);
    // Quand le triage est confirmé
    const r = await confirmTriage(t, st.case.id, { lackOfEfficacyUnusual: true });
    // Alors une échéance "M1_HC_DOMESTIC_UNUSUAL_LOE_15D" est créée
    expect(r.isSerious).toBe(false);
    expect(
      (await t.platform.deadlines.listForEntity(caseRef(st.case.id))).map((d) => d.rule),
    ).toEqual(['M1_HC_DOMESTIC_UNUSUAL_LOE_15D']);
  });
});
