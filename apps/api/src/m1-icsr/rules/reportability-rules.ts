/**
 * Moteur de règles de déclarabilité de M1 (lot M1-21) — fonctions pures, jeu de règles versionné
 * (REQ-M1-033 : la version figure dans chaque décision ; toute modification de ce fichier change
 * `M1_RULE_SET_VERSION` et passe par la revue et l'approbation de `pv_head`).
 *
 * Sources : RAD C.01.017 a) et b) (REQ-M1-002, 003), C.01.001 (REQ-M1-004, « médicalement
 * important » = grave, QO-03), Avis 4.3 (REQ-M1-011, cas étrangers, QO-05), C.08.007 h) et
 * C.08.008 (REQ-M1-025, manque d'efficacité inhabituel pour tous les DIN, QO-23), LD-EI §4.2
 * (REQ-M1-008, cas sollicités), §3.4 et E2D(R1) §5.2 (REQ-M1-014, 015), GUI-0102 (REQ-M1-017).
 *
 * @packageDocumentation
 */
import type { SourceNature, VersionKind } from '@biovigil/contracts/m1';
import type { TriageFlags } from '../common/flags.js';

/** Version du jeu de règles (tracée dans `IcsrReportabilityDecision.ruleSetVersion`). */
export const M1_RULE_SET_VERSION = 'm1-hc-reportability@1.0.0';

/** Critères de gravité d'une réaction (E.i.3.2a-f). */
export interface SeriousnessFacts {
  seriousDeath: boolean;
  seriousLifeThreat: boolean;
  seriousHospital: boolean;
  seriousDisability: boolean;
  seriousCongenital: boolean;
  seriousOtherMedical: boolean;
}

/** Gravité au sens du RAD C.01.001, « autre condition médicalement importante » selon QO-03. */
export function isSeriousReaction(
  r: SeriousnessFacts,
  flags: Pick<TriageFlags, 'treatMedicallyImportantAsSerious'>,
): boolean {
  return (
    r.seriousDeath ||
    r.seriousLifeThreat ||
    r.seriousHospital ||
    r.seriousDisability ||
    r.seriousCongenital ||
    (flags.treatMedicallyImportantAsSerious && r.seriousOtherMedical)
  );
}

/** Faits d'un cas soumis au moteur (sans PII). */
export interface ReportabilityFacts {
  versionKind: VersionKind;
  significantNewInfo: boolean;
  /** Une version antérieure a déjà été déclarée (ou déclarable) à Santé Canada. */
  previouslyReportableToHc: boolean;
  /** Une version antérieure a été soumise à Santé Canada. */
  previouslySubmittedToHc: boolean;
  /** Une version antérieure était grave. */
  previouslySerious: boolean;
  isSerious: boolean;
  /** Au moins un couple (suspect Biomed, réaction) imprévu selon la monographie canadienne. */
  isUnexpected: boolean;
  /** Pays de survenue = Canada (ou inconnu, `UNKNOWN_COUNTRY_IS_DOMESTIC`). */
  isDomestic: boolean;
  sourceNature: SourceNature;
  /** Cas sollicité : au moins une possibilité raisonnable de lien causal (REQ-M1-008). */
  reasonablePossibility: boolean;
  /** Au moins un produit suspect ou interactif de Biomed. */
  hasBiomedSuspect: boolean;
  /** Le produit suspect est celui du concédant vendu à l'étranger (marque étrangère). */
  foreignLicensorBrand: boolean;
  /** Exclusion documentée par les critères de l'Avis 4.3 (medical_reviewer). */
  foreignExcluded: boolean;
  /** Manque d'efficacité (`lack_of_efficacy`) jugé inhabituel. */
  unusualLackOfEfficacy: boolean;
  /** Le produit est une « drogue nouvelle » au sens du titre 8 (connu), sinon `undefined`. */
  isNewDrugDiv8?: boolean;
  /** Cas connu seulement par la base Canada Vigilance (QO-04). */
  cvDatabaseOnly: boolean;
  /** Concédant du produit suspect (entente de PV). */
  licensorPartnerId?: string;
}

/** Décision proposée par le moteur. */
export interface RuleDecision {
  destination: 'HC_CV' | 'LICENSOR';
  partnerId?: string;
  required: boolean;
  ruleCode?: string;
  /** Codes de motif (sans PII), séparés par « ; » dans la décision enregistrée. */
  reasons: string[];
}

/** Résultat du moteur. */
export interface ReportabilityOutcome {
  ruleSetVersion: string;
  decisions: RuleDecision[];
  /** Cas grave reclassé non grave avant soumission : fermer l'échéance d'origine (`M1_HC_DOWNGRADE_STOP`). */
  downgradeStop: boolean;
}

/** Applique le jeu de règles. */
export function evaluateReportability(
  f: ReportabilityFacts,
  flags: TriageFlags,
): ReportabilityOutcome {
  return {
    ruleSetVersion: M1_RULE_SET_VERSION,
    decisions: [hcDecision(f, flags), ...licensorDecisions(f)],
    downgradeStop: f.previouslySerious && !f.isSerious && !f.previouslySubmittedToHc,
  };
}

function hcDecision(f: ReportabilityFacts, flags: TriageFlags): RuleDecision {
  const no = (...reasons: string[]): RuleDecision => ({
    destination: 'HC_CV',
    required: false,
    reasons,
  });
  const yes = (ruleCode: string, ...reasons: string[]): RuleDecision => ({
    destination: 'HC_CV',
    required: true,
    ruleCode,
    reasons:
      f.cvDatabaseOnly && !flags.cvDbCasesAutoSubmit
        ? [...reasons, 'cv_db_case_manual_submission_review']
        : reasons,
  });

  if (!f.hasBiomedSuspect) return no('no_biomed_suspect_product');
  if (f.sourceNature === 'solicited' && !f.reasonablePossibility) {
    return no('solicited_without_reasonable_possibility');
  }

  // Qualification réglementaire de la version courante.
  const foreignConcernsBiomed =
    !f.foreignExcluded && (!f.foreignLicensorBrand || flags.licensorForeignProductIsBiomed);
  const domesticSerious = f.isDomestic && f.isSerious;
  const foreignSeriousUnexpected =
    !f.isDomestic && f.isSerious && f.isUnexpected && foreignConcernsBiomed;
  const loe =
    f.isDomestic &&
    f.unusualLackOfEfficacy &&
    (f.isNewDrugDiv8 === true || flags.loeRuleForAllBiomedDins);
  const qualifies = domesticSerious || foreignSeriousUnexpected || loe;

  if (f.versionKind === 'amendment') {
    return f.previouslySubmittedToHc
      ? yes('M1_HC_AMENDMENT_INTERNAL_30D', 'amendment_of_submitted_case', 'no_new_day0')
      : no('amendment_of_unsubmitted_case');
  }
  if (f.versionKind === 'followup' || f.versionKind === 'nullification') {
    if (f.versionKind === 'nullification') {
      return f.previouslySubmittedToHc
        ? yes('M1_HC_NULLIFICATION_INTERNAL_15D', 'nullification_of_submitted_case')
        : no('nullification_of_unsubmitted_case');
    }
    if (!f.significantNewInfo) return no('followup_without_significant_new_info');
    if (qualifies && (f.previouslyReportableToHc || f.isSerious)) {
      return yes(
        'M1_HC_SIGNIFICANT_FOLLOWUP_15D',
        f.previouslyReportableToHc
          ? 'significant_followup_of_reportable_case'
          : 'case_became_serious',
      );
    }
    return no(
      f.previouslySerious && !f.isSerious ? 'downgraded_to_non_serious' : 'followup_not_reportable',
    );
  }

  if (domesticSerious)
    return yes('M1_HC_SERIOUS_DOMESTIC_ADR_15D', 'serious', 'domestic_or_unknown_country');
  if (foreignSeriousUnexpected) {
    return yes(
      'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D',
      'serious',
      'unexpected_per_canadian_monograph',
      'foreign',
      f.foreignLicensorBrand
        ? 'licensor_foreign_product_presumed_biomed'
        : 'not_excluded_by_notice_4_3',
    );
  }
  if (loe) {
    return yes(
      'M1_HC_DOMESTIC_UNUSUAL_LOE_15D',
      'unusual_lack_of_efficacy',
      f.isNewDrugDiv8 === true ? 'new_drug_div8' : 'loe_rule_all_biomed_dins',
    );
  }
  if (!f.isSerious) return no('non_serious');
  if (!f.isDomestic && f.foreignExcluded) return no('foreign_excluded_notice_4_3');
  if (!f.isDomestic && f.foreignLicensorBrand && !flags.licensorForeignProductIsBiomed) {
    return no('foreign_licensor_product_not_biomed');
  }
  return no('foreign_serious_expected');
}

function licensorDecisions(f: ReportabilityFacts): RuleDecision[] {
  if (!f.licensorPartnerId || !f.hasBiomedSuspect) return [];
  if (f.versionKind === 'amendment' && !f.significantNewInfo) {
    return [
      {
        destination: 'LICENSOR',
        partnerId: f.licensorPartnerId,
        required: false,
        reasons: ['amendment_per_sdea'],
      },
    ];
  }
  return [
    {
      destination: 'LICENSOR',
      partnerId: f.licensorPartnerId,
      required: true,
      ruleCode: f.isSerious ? 'M1_PARTNER_OUTBOUND_SERIOUS' : 'M1_PARTNER_OUTBOUND_NONSERIOUS',
      reasons: [f.isSerious ? 'serious_licensed_product' : 'non_serious_licensed_product'],
    },
  ];
}
