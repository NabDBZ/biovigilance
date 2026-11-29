/**
 * Indicateurs de configuration de M1 (§6 ; `M1_FEATURE_FLAGS` du manifeste, INT-15), lus avec
 * leur **valeur prudente** par défaut (CLAUDE.md §7). Les valeurs approuvées viennent de M0
 * (`core.config.changed`) par la source {@link M1FlagSource} ; tant qu'aucune valeur approuvée
 * n'existe, la valeur prudente du manifeste s'applique.
 *
 * @packageDocumentation
 */
import { M1_FEATURE_FLAGS } from '@biovigil/contracts/m1';

/** Nom (spec §6) d'un indicateur de M1. */
export type M1FlagName =
  | 'HC_CV_FORMAT'
  | 'HC_REGIONAL_PROFILE'
  | 'TREAT_MEDICALLY_IMPORTANT_AS_SERIOUS'
  | 'UNKNOWN_COUNTRY_IS_DOMESTIC'
  | 'FATAL_NOT_LISTED_IS_UNEXPECTED'
  | 'LOE_RULE_ENABLED_FOR_ALL_BIOMED_DINS'
  | 'TRANSMIT_REPORTER_IDENTITY_TO_HC'
  | 'TRANSMIT_PATIENT_DOB_TO_HC'
  | 'FLAG_LIT_ATTACH'
  | 'CV_DB_IMPORT_ENABLED'
  | 'CV_DB_CASES_AUTO_SUBMIT'
  | 'DUE_TIME_MODE'
  | 'INTERNAL_TARGET_ON_TIME_RATE';

/**
 * Indicateurs propres à M1 introduits par les lots M1-17 et M1-21 pour des questions ouvertes
 * sans indicateur au manifeste (demande de contrat `2026-11-29-m1-domaine.md`) :
 * - `PARTNER_AWARENESS_STARTS_CLOCK` (QO-16) : la connaissance par le partenaire ou le tiers
 *   mandaté fait courir le jour 0 ; prudent : `true` ;
 * - `LICENSOR_FOREIGN_PRODUCT_IS_BIOMED` (QO-05, Q-06) : un cas étranger du produit du concédant
 *   concerne le produit Biomed ; prudent : `true`.
 */
export type M1LocalFlagName =
  | 'PARTNER_AWARENESS_STARTS_CLOCK'
  | 'LICENSOR_FOREIGN_PRODUCT_IS_BIOMED';

/** Valeur d'un indicateur. */
export type M1FlagValue = boolean | string | number;

/** Valeurs prudentes des indicateurs locaux (non encore au manifeste). */
export const M1_LOCAL_FLAG_DEFAULTS: Readonly<Record<M1LocalFlagName, boolean>> = {
  PARTNER_AWARENESS_STARTS_CLOCK: true,
  LICENSOR_FOREIGN_PRODUCT_IS_BIOMED: true,
};

/** Source des valeurs approuvées (clé `m1.<nom>` ; `undefined` si aucune valeur approuvée). */
export interface M1FlagSource {
  approvedValue(key: string): Promise<M1FlagValue | undefined>;
}

/** Source en mémoire (tests, ou cache alimenté par `core.config.changed`). */
export class InMemoryM1FlagSource implements M1FlagSource {
  private readonly values = new Map<string, M1FlagValue>();

  set(name: M1FlagName | M1LocalFlagName, value: M1FlagValue): void {
    this.values.set(`m1.${name.toLowerCase()}`, value);
  }

  async approvedValue(key: string): Promise<M1FlagValue | undefined> {
    return this.values.get(key);
  }
}

/** Lecture des indicateurs de M1 avec valeur prudente. */
export class M1Flags {
  constructor(private readonly source: M1FlagSource = new InMemoryM1FlagSource()) {}

  /** Valeur prudente du manifeste ou des indicateurs locaux. */
  static prudentDefault(name: M1FlagName | M1LocalFlagName): M1FlagValue {
    const local = (M1_LOCAL_FLAG_DEFAULTS as Record<string, boolean>)[name];
    if (local !== undefined) return local;
    const def = M1_FEATURE_FLAGS.find((f) => f.specName === name);
    if (!def) throw new Error(`indicateur M1 inconnu : ${name}`);
    return def.prudentDefault;
  }

  async value(name: M1FlagName | M1LocalFlagName): Promise<M1FlagValue> {
    return (
      (await this.source.approvedValue(`m1.${name.toLowerCase()}`)) ?? M1Flags.prudentDefault(name)
    );
  }

  async bool(name: M1FlagName | M1LocalFlagName): Promise<boolean> {
    return (await this.value(name)) === true;
  }

  /** Instantané de tous les indicateurs utiles au triage (tracé dans la décision). */
  async triageSnapshot(): Promise<TriageFlags> {
    return {
      treatMedicallyImportantAsSerious: await this.bool('TREAT_MEDICALLY_IMPORTANT_AS_SERIOUS'),
      unknownCountryIsDomestic: await this.bool('UNKNOWN_COUNTRY_IS_DOMESTIC'),
      fatalNotListedIsUnexpected: await this.bool('FATAL_NOT_LISTED_IS_UNEXPECTED'),
      loeRuleForAllBiomedDins: await this.bool('LOE_RULE_ENABLED_FOR_ALL_BIOMED_DINS'),
      licensorForeignProductIsBiomed: await this.bool('LICENSOR_FOREIGN_PRODUCT_IS_BIOMED'),
      cvDbCasesAutoSubmit: await this.bool('CV_DB_CASES_AUTO_SUBMIT'),
    };
  }
}

/** Indicateurs qui influencent le triage et la déclarabilité. */
export interface TriageFlags {
  /** QO-03 : E.i.3.2f « autre condition médicalement importante » = grave. */
  treatMedicallyImportantAsSerious: boolean;
  /** Pays inconnu ⇒ canadien. */
  unknownCountryIsDomestic: boolean;
  /** Décès non mentionné dans la monographie ⇒ imprévu. */
  fatalNotListedIsUnexpected: boolean;
  /** QO-23 (Q-05) : règle du manque d'efficacité inhabituel pour tous les DIN Biomed. */
  loeRuleForAllBiomedDins: boolean;
  /** QO-05 (Q-06) : cas étranger du produit du concédant = produit Biomed. */
  licensorForeignProductIsBiomed: boolean;
  /** QO-04 : cas connus seulement par Canada Vigilance soumis automatiquement. */
  cvDbCasesAutoSubmit: boolean;
}

/** Indicateurs prudents (valeurs par défaut). */
export const PRUDENT_TRIAGE_FLAGS: TriageFlags = {
  treatMedicallyImportantAsSerious: true,
  unknownCountryIsDomestic: true,
  fatalNotListedIsUnexpected: true,
  loeRuleForAllBiomedDins: true,
  licensorForeignProductIsBiomed: true,
  cvDbCasesAutoSubmit: false,
};
