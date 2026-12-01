/** Règles codées de M3 : tables de décision §3.2 et §3.4 ligne par ligne, fenêtres du §6. */
import { describe, expect, it } from 'vitest';
import * as m3 from '../../src/m3/index.js';

const RETRIEVED = '2027-03-15T03:30:00.000Z'; // 14 mars 2027, 23 h 30 HAE

describe('REQ-M3-009 REQ-M3-010 computeLiteratureDay0 (§3.2)', () => {
  it('ligne 1 : critères visibles dans la notice → récupération de la notice (date HE)', () => {
    expect(
      m3.computeLiteratureDay0({ firstRetrievedAt: RETRIEVED, criteriaSource: 'notice' }),
    ).toEqual({ day0: '2027-03-14', basis: 'notice_retrieval' });
  });

  it('ligne 2 : critères établis au texte intégral → réception du texte', () => {
    expect(
      m3.computeLiteratureDay0({
        firstRetrievedAt: RETRIEVED,
        criteriaSource: 'full_text',
        fullTextReceivedAt: '2027-03-18T15:00:00Z',
      }),
    ).toEqual({ day0: '2027-03-18', basis: 'full_text_receipt' });
    expect(() =>
      m3.computeLiteratureDay0({ firstRetrievedAt: RETRIEVED, criteriaSource: 'full_text' }),
    ).toThrow(m3.M3Day0InputError);
  });

  it('ligne 3 : transmis par un tiers sous contrat → réception par le tiers', () => {
    expect(
      m3.computeLiteratureDay0({
        firstRetrievedAt: RETRIEVED,
        criteriaSource: 'full_text',
        receivedByContractorAt: '2027-03-10T12:00:00Z',
      }),
    ).toEqual({ day0: '2027-03-10', basis: 'contractor_receipt' });
  });

  it('ligne 4 : démarche auprès de l’auteur → date à laquelle les critères sont réunis', () => {
    expect(
      m3.computeLiteratureDay0({
        firstRetrievedAt: RETRIEVED,
        criteriaSource: 'author_response',
        authorCriteriaMetAt: '2027-04-02T14:00:00Z',
      }),
    ).toEqual({ day0: '2027-04-02', basis: 'author_followup' });
    expect(() =>
      m3.computeLiteratureDay0({ firstRetrievedAt: RETRIEVED, criteriaSource: 'author_response' }),
    ).toThrow(/authorCriteriaMetAt/);
  });

  it('ligne 5 : résumé de congrès → récupération du résumé', () => {
    expect(
      m3.computeLiteratureDay0({
        firstRetrievedAt: RETRIEVED,
        criteriaSource: 'notice',
        isConferenceAbstract: true,
      }),
    ).toEqual({ day0: '2027-03-14', basis: 'conference_abstract' });
  });

  it('ligne 6 : information de suivi importante → nouvelle date de réception', () => {
    expect(
      m3.computeLiteratureDay0({
        firstRetrievedAt: RETRIEVED,
        criteriaSource: 'notice',
        followUpReceivedAt: '2027-05-01T16:00:00Z',
      }),
    ).toEqual({ day0: '2027-05-01', basis: 'followup_information' });
  });

  it('torontoDateOf refuse un instant invalide', () => {
    expect(() => m3.torontoDateOf('demain')).toThrow(RangeError);
  });
});

describe('REQ-M3-011 REQ-M3-012 attributeProduct (§3.4)', () => {
  const known = { sameActiveIngredient: true, authorSuspectsProduct: true } as const;

  it('étape 1 : ingrédient actif différent → not_applicable', () => {
    expect(m3.attributeProduct({ sameActiveIngredient: false }).decision).toBe('not_applicable');
  });
  it('étape 2 : l’auteur ne suspecte pas le produit → other_mah_product_suspected', () => {
    expect(
      m3.attributeProduct({ sameActiveIngredient: true, authorSuspectsProduct: false }),
    ).toMatchObject({ decision: 'other_mah_product_suspected', step: 2 });
  });
  it('étape 3 : marque Biomed → produit Biomed', () => {
    expect(m3.attributeProduct({ ...known, citedBrand: 'biomed' })).toMatchObject({
      decision: 'own_product',
      step: 3,
      brandNotIdentified: false,
    });
  });
  it('étape 4 : marque d’un autre titulaire → exclusion « nom du produit »', () => {
    expect(m3.attributeProduct({ ...known, citedBrand: 'other_mah' })).toMatchObject({
      decision: 'excluded_not_own_product',
      exclusionCriterion: 'product_name',
    });
  });
  it('étape 4 : marque du concédant, produit identique → présumé Biomed, à confirmer (Q-02)', () => {
    expect(m3.attributeProduct({ ...known, citedBrand: 'licensor_identical' })).toMatchObject({
      decision: 'presumed_own_product',
      presumedOwnProduct: true,
      openQuestion: 'Q-02',
    });
  });
  it('étape 5 : sans marque — pays, forme et statut de commercialisation', () => {
    const none = { ...known, citedBrand: 'none' } as const;
    const all = {
      ...none,
      eventCountryMarketedByBiomed: true,
      dosageFormMarketedByBiomed: true,
      exposureBeforeFirstSale: false,
    };
    expect(m3.attributeProduct({ ...all, eventCountryMarketedByBiomed: false })).toMatchObject({
      exclusionCriterion: 'country_of_marketing',
      brandNotIdentified: true,
    });
    expect(
      m3.attributeProduct({ ...all, dosageFormMarketedByBiomed: false }).exclusionCriterion,
    ).toBe('pharmaceutical_form');
    expect(m3.attributeProduct({ ...all, exposureBeforeFirstSale: true }).exclusionCriterion).toBe(
      'marketing_status',
    );
    expect(m3.attributeProduct(all)).toEqual({
      decision: 'presumed_own_product',
      step: 5,
      presumedOwnProduct: true,
      brandNotIdentified: true,
    });
  });
  it('étape 6 : doute (valeur inconnue) → présumé Biomed', () => {
    expect(m3.attributeProduct({}).step).toBe(6);
    expect(m3.attributeProduct({ ...known }).decision).toBe('presumed_own_product');
    expect(m3.attributeProduct({ ...known, citedBrand: 'none' })).toMatchObject({ step: 6 });
    expect(m3.attributeProduct({ sameActiveIngredient: true, citedBrand: 'biomed' })).toMatchObject(
      {
        step: 6,
        brandNotIdentified: false,
      },
    );
  });
});

describe('REQ-M3-006 dédoublonnage (§3.3)', () => {
  it('ordre PMID, DOI normalisé, PUI', () => {
    expect(m3.dedupeKey({ pmid: ' 123 ', doi: '10.1/x' })).toEqual({
      matchedBy: 'pmid',
      value: '123',
    });
    expect(m3.dedupeKey({ doi: 'https://doi.org/10.1000/ABC' })).toEqual({
      matchedBy: 'doi',
      value: '10.1000/abc',
    });
    expect(m3.dedupeKey({ embasePui: 'L123456' })).toEqual({ matchedBy: 'pui', value: 'L123456' });
    expect(m3.dedupeKey({})).toBeUndefined();
    expect(m3.normalizeDoi('doi: 10.5/Y')).toBe('10.5/y');
  });
  it('empreinte : titre normalisé + premier auteur + année', () => {
    expect(m3.fingerprintSource('Hépatite fulminante : un cas !', 'Côté', 2027)).toBe(
      'hepatite fulminante un cas|cote|2027',
    );
  });
});

describe('REQ-M3-001 REQ-M3-008 fenêtres (§6)', () => {
  it('nextWindow : depuis la dernière fenêtre, ou la date d’effet ; jusqu’à la veille', () => {
    expect(m3.nextWindow(null, '2027-01-01', '2027-01-08')).toEqual({
      windowFrom: '2027-01-01',
      windowTo: '2027-01-07',
    });
    expect(m3.nextWindow({ windowTo: '2027-01-07' }, '2027-01-01', '2027-01-15')).toEqual({
      windowFrom: '2027-01-07',
      windowTo: '2027-01-14',
    });
    expect(() => m3.nextWindow(null, '2027-01-08', '2027-01-08')).toThrow(RangeError);
  });

  it('coverageGaps : vide si couvert ; écarts au début, au milieu et à la fin', () => {
    const runs = [
      { windowFrom: '2027-01-01', windowTo: '2027-01-07' },
      { windowFrom: '2027-01-07', windowTo: '2027-01-14' },
    ];
    expect(m3.coverageGaps(runs, '2027-01-01', '2027-01-14')).toEqual([]);
    expect(
      m3.coverageGaps(
        [
          { windowFrom: '2027-01-05', windowTo: '2027-01-10' },
          { windowFrom: '2027-01-03', windowTo: '2027-01-04' },
          { windowFrom: '2027-01-13', windowTo: '2027-01-15' },
          { windowFrom: '2027-01-06', windowTo: '2027-01-05' },
          { windowFrom: '2027-02-01', windowTo: '2027-02-05' },
        ],
        '2027-01-01',
        '2027-01-20',
      ),
    ).toEqual([
      { from: '2027-01-01', to: '2027-01-02' },
      { from: '2027-01-11', to: '2027-01-12' },
      { from: '2027-01-16', to: '2027-01-20' },
    ]);
    expect(m3.coverageGaps([], '2027-01-01', '2027-01-01')).toEqual([
      { from: '2027-01-01', to: '2027-01-01' },
    ]);
    expect(
      m3.coverageGaps(
        [{ windowFrom: '2026-12-01', windowTo: '2027-02-01' }],
        '2027-01-01',
        '2027-01-31',
      ),
    ).toEqual([]);
    expect(() => m3.coverageGaps([], '2027-01-02', '2027-01-01')).toThrow(RangeError);
    expect(() => m3.coverageGaps([], '2027-02-30', '2027-03-01')).toThrow(RangeError);
    expect(() => m3.coverageGaps([], '2027/01/01', '2027-03-01')).toThrow(RangeError);
  });

  it('splitWindowIfOver : bissection au-delà de 10 000 résultats', () => {
    const w = { windowFrom: '2027-01-01', windowTo: '2027-01-10' };
    expect(m3.splitWindowIfOver(10_000, w)).toEqual([w]);
    expect(m3.splitWindowIfOver(10_001, w)).toEqual([
      { windowFrom: '2027-01-01', windowTo: '2027-01-05' },
      { windowFrom: '2027-01-06', windowTo: '2027-01-10' },
    ]);
    expect(
      m3.splitWindowIfOver(5, { windowFrom: '2027-01-01', windowTo: '2027-01-02' }, 4),
    ).toEqual([
      { windowFrom: '2027-01-01', windowTo: '2027-01-01' },
      { windowFrom: '2027-01-02', windowTo: '2027-01-02' },
    ]);
    expect(() =>
      m3.splitWindowIfOver(20_000, { windowFrom: '2027-01-01', windowTo: '2027-01-01' }),
    ).toThrow(m3.M3WindowSplitError);
    expect(() =>
      m3.splitWindowIfOver(1, { windowFrom: '2027-01-02', windowTo: '2027-01-01' }),
    ).toThrow(RangeError);
    expect(m3.addDays('2027-12-31', 1)).toBe('2028-01-01');
  });
});

describe('DTO M3', () => {
  const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
  it('REQ-M3-004 fréquence > 14 j : justification obligatoire', () => {
    expect(m3.m3StrategyPatchBodySchema.safeParse({ frequencyDays: 21 }).success).toBe(false);
    expect(
      m3.m3StrategyPatchBodySchema.safeParse({
        frequencyDays: 21,
        riskJustification: 'faible risque',
      }).success,
    ).toBe(true);
  });
  it('REQ-M3-010 modification du jour 0 : motif obligatoire', () => {
    const esign = { challengeId: ID, idToken: 'a.b.c' };
    expect(
      m3.m3OutcomeConfirmBodySchema.safeParse({ esign, day0Override: '2027-01-01' }).success,
    ).toBe(false);
    expect(
      m3.m3OutcomeConfirmBodySchema.safeParse({
        esign,
        day0Override: '2027-01-01',
        reason: 'erreur',
      }).success,
    ).toBe(true);
  });
  it('issues : critère manquant ou d’exclusion obligatoire', () => {
    expect(
      m3.m3OutcomeProposalSchema.safeParse({ substanceId: ID, type: 'invalid_case' }).success,
    ).toBe(false);
    expect(
      m3.m3OutcomeProposalSchema.safeParse({
        substanceId: ID,
        type: 'excluded_not_own_product',
        exclusionCriterion: 'product_name',
      }).success,
    ).toBe(true);
  });
});
