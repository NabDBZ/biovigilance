// M1-21 : matrice de décision exhaustive (gravité × caractère prévu × pays × source × produit sous
// licence) et cas particuliers du jeu de règles. REQ-M1-002, 003, 004, 008, 011, 014, 015, 017,
// 025, 028, 033 ; QO-03, QO-04, QO-05, QO-23 (valeurs prudentes).
import { describe, expect, it } from 'vitest';
import { PRUDENT_TRIAGE_FLAGS, type TriageFlags } from '../common/flags.js';
import {
  M1_RULE_SET_VERSION,
  evaluateReportability,
  isSeriousReaction,
  type ReportabilityFacts,
} from './reportability-rules.js';

const base: ReportabilityFacts = {
  versionKind: 'initial',
  significantNewInfo: true,
  previouslyReportableToHc: false,
  previouslySubmittedToHc: false,
  previouslySerious: false,
  isSerious: true,
  isUnexpected: false,
  isDomestic: true,
  sourceNature: 'unsolicited',
  reasonablePossibility: false,
  hasBiomedSuspect: true,
  foreignLicensorBrand: false,
  foreignExcluded: false,
  unusualLackOfEfficacy: false,
  cvDatabaseOnly: false,
};

const hc = (f: Partial<ReportabilityFacts>, flags: TriageFlags = PRUDENT_TRIAGE_FLAGS) =>
  evaluateReportability({ ...base, ...f }, flags).decisions.find((d) => d.destination === 'HC_CV')!;

/** Oracle écrit depuis le tableau §6 de la spec (indépendant de l'implémentation). */
function expectedHcRule(c: {
  serious: boolean;
  unexpected: boolean;
  domestic: boolean;
  source: 'spontaneous' | 'solicited_rp' | 'solicited_no_rp';
}): string | undefined {
  if (c.source === 'solicited_no_rp') return undefined; // REQ-M1-008
  if (c.serious && c.domestic) return 'M1_HC_SERIOUS_DOMESTIC_ADR_15D'; // quel que soit le caractère prévu
  if (c.serious && !c.domestic && c.unexpected) return 'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D';
  return undefined; // non graves et graves prévus étrangers : sommaire annuel (REQ-M1-028)
}

describe('M1-21 matrice de déclarabilité exhaustive', () => {
  const cases: [
    boolean,
    boolean,
    boolean,
    'spontaneous' | 'solicited_rp' | 'solicited_no_rp',
    boolean,
  ][] = [];
  for (const serious of [true, false])
    for (const unexpected of [true, false])
      for (const domestic of [true, false])
        for (const source of ['spontaneous', 'solicited_rp', 'solicited_no_rp'] as const)
          for (const licensed of [true, false])
            cases.push([serious, unexpected, domestic, source, licensed]);

  it('couvre les 48 combinaisons', () => expect(cases).toHaveLength(48));

  it.each(cases)(
    '@REQ-M1-002 @REQ-M1-003 @REQ-M1-008 @REQ-M1-017 grave=%s imprévu=%s canadien=%s source=%s licence=%s',
    (serious, unexpected, domestic, source, licensed) => {
      const out = evaluateReportability(
        {
          ...base,
          isSerious: serious,
          isUnexpected: unexpected,
          isDomestic: domestic,
          sourceNature: source === 'spontaneous' ? 'unsolicited' : 'solicited',
          reasonablePossibility: source === 'solicited_rp',
          ...(licensed ? { licensorPartnerId: 'licensor-synth' } : {}),
        },
        PRUDENT_TRIAGE_FLAGS,
      );
      expect(out.ruleSetVersion).toBe(M1_RULE_SET_VERSION);
      const hcD = out.decisions.find((d) => d.destination === 'HC_CV')!;
      const rule = expectedHcRule({ serious, unexpected, domestic, source });
      expect(hcD.required).toBe(rule !== undefined);
      expect(hcD.ruleCode).toBe(rule);
      expect(hcD.reasons.length).toBeGreaterThan(0);
      const lic = out.decisions.filter((d) => d.destination === 'LICENSOR');
      if (licensed) {
        expect(lic).toEqual([
          expect.objectContaining({
            required: true,
            partnerId: 'licensor-synth',
            ruleCode: serious ? 'M1_PARTNER_OUTBOUND_SERIOUS' : 'M1_PARTNER_OUTBOUND_NONSERIOUS',
          }),
        ]);
      } else {
        expect(lic).toEqual([]);
      }
    },
  );
});

describe('M1-21 règles particulières', () => {
  it('@REQ-M1-004 QO-03 « autre condition médicalement importante » = grave (indicateur prudent)', () => {
    const r = {
      seriousDeath: false,
      seriousLifeThreat: false,
      seriousHospital: false,
      seriousDisability: false,
      seriousCongenital: false,
      seriousOtherMedical: true,
    };
    expect(isSeriousReaction(r, PRUDENT_TRIAGE_FLAGS)).toBe(true);
    expect(isSeriousReaction(r, { treatMedicallyImportantAsSerious: false })).toBe(false);
    expect(isSeriousReaction({ ...r, seriousOtherMedical: false }, PRUDENT_TRIAGE_FLAGS)).toBe(
      false,
    );
  });

  it('@REQ-M1-011 QO-05 cas étranger du produit du concédant : déclarable si grave et imprévu', () => {
    const f = { isDomestic: false, isUnexpected: true, foreignLicensorBrand: true };
    expect(hc(f)).toMatchObject({
      required: true,
      ruleCode: 'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D',
      reasons: expect.arrayContaining(['licensor_foreign_product_presumed_biomed']),
    });
    expect(hc(f, { ...PRUDENT_TRIAGE_FLAGS, licensorForeignProductIsBiomed: false })).toMatchObject(
      {
        required: false,
        reasons: ['foreign_licensor_product_not_biomed'],
      },
    );
  });

  it('@REQ-M1-011 exclusion documentée par les critères de l’Avis 4.3', () => {
    expect(hc({ isDomestic: false, isUnexpected: true, foreignExcluded: true })).toMatchObject({
      required: false,
      reasons: ['foreign_excluded_notice_4_3'],
    });
  });

  it('@REQ-M1-025 QO-23 manque d’efficacité inhabituel au Canada : règle active pour tous les DIN', () => {
    const f = { isSerious: false, unusualLackOfEfficacy: true };
    expect(hc(f)).toMatchObject({ required: true, ruleCode: 'M1_HC_DOMESTIC_UNUSUAL_LOE_15D' });
    expect(hc(f, { ...PRUDENT_TRIAGE_FLAGS, loeRuleForAllBiomedDins: false }).required).toBe(false);
    expect(
      hc({ ...f, isNewDrugDiv8: true }, { ...PRUDENT_TRIAGE_FLAGS, loeRuleForAllBiomedDins: false })
        .ruleCode,
    ).toBe('M1_HC_DOMESTIC_UNUSUAL_LOE_15D');
    expect(hc({ ...f, isDomestic: false }).required).toBe(false);
    // Grave et inhabituel : la règle des cas graves canadiens prime (même échéance).
    expect(hc({ unusualLackOfEfficacy: true }).ruleCode).toBe('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
  });

  it('@REQ-M1-014 suivi important d’un cas déclarable ou devenu grave ; suivi mineur sans échéance', () => {
    const fu = { versionKind: 'followup' as const, previouslyReportableToHc: true };
    expect(hc(fu).ruleCode).toBe('M1_HC_SIGNIFICANT_FOLLOWUP_15D');
    expect(hc({ ...fu, previouslyReportableToHc: false }).reasons).toEqual(['case_became_serious']);
    expect(hc({ ...fu, significantNewInfo: false })).toMatchObject({ required: false });
    expect(hc({ ...fu, isSerious: false, previouslySerious: true })).toMatchObject({
      required: false,
      reasons: ['downgraded_to_non_serious'],
    });
  });

  it('@REQ-M1-014 cas grave reclassé non grave avant soumission : M1_HC_DOWNGRADE_STOP', () => {
    const f = {
      ...base,
      versionKind: 'followup' as const,
      isSerious: false,
      previouslySerious: true,
    };
    expect(evaluateReportability(f, PRUDENT_TRIAGE_FLAGS).downgradeStop).toBe(true);
    expect(
      evaluateReportability({ ...f, previouslySubmittedToHc: true }, PRUDENT_TRIAGE_FLAGS)
        .downgradeStop,
    ).toBe(false);
  });

  it('@REQ-M1-015 amendement d’un cas soumis : délai interne de 30 j, pas de nouveau jour 0', () => {
    expect(
      hc({ versionKind: 'amendment', significantNewInfo: false, previouslySubmittedToHc: true }),
    ).toMatchObject({
      required: true,
      ruleCode: 'M1_HC_AMENDMENT_INTERNAL_30D',
      reasons: ['amendment_of_submitted_case', 'no_new_day0'],
    });
    expect(hc({ versionKind: 'amendment', significantNewInfo: false }).required).toBe(false);
  });

  it('@REQ-M1-016 annulation d’un cas soumis : délai interne de 15 j', () => {
    expect(hc({ versionKind: 'nullification', previouslySubmittedToHc: true }).ruleCode).toBe(
      'M1_HC_NULLIFICATION_INTERNAL_15D',
    );
    expect(hc({ versionKind: 'nullification' }).required).toBe(false);
  });

  it('aucun produit suspect de Biomed : non déclarable par Biomed', () => {
    expect(hc({ hasBiomedSuspect: false })).toMatchObject({
      required: false,
      reasons: ['no_biomed_suspect_product'],
    });
  });

  it('QO-04 cas connu seulement par Canada Vigilance : échéance prudente, décision de soumission manuelle', () => {
    expect(hc({ cvDatabaseOnly: true })).toMatchObject({
      required: true,
      reasons: expect.arrayContaining(['cv_db_case_manual_submission_review']),
    });
  });
});
