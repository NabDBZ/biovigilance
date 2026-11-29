/**
 * Indicateurs de M5 (`M5_FEATURE_FLAGS` du manifeste, INT-15) lus avec leur **valeur prudente**
 * par défaut (CLAUDE.md §7), et valeurs prudentes des questions ouvertes (QO-39, QO-43, QO-44,
 * QO-47, QO-48, QO-57, QO-67 de `annexes/QUESTIONS_OUVERTES.md`) tant qu'aucune décision n'est
 * approuvée.
 *
 * @packageDocumentation
 */
import type { SettingsService } from '@biovigil/contracts';
import { M5_FEATURE_FLAGS } from '@biovigil/contracts/m5';

/** Nom (spec) d'un indicateur booléen de M5. */
export type M5FlagName =
  | 'M5_ZERO_QTY_DECLARATION'
  | 'M5_FORECAST_USE_BENCHMARK'
  | 'M5_LLM_SUMMARY'
  | 'M5_NPV_R2_VARIANT'
  | 'M5_REPORT_QA_REVIEW';

/** Valeurs prudentes des questions ouvertes (aucune valeur réglementaire inventée). */
export const M5_PRUDENT = {
  /** QO-39 : norme de la nouvelle licence RSD en **jours civils** (et non 30 jours ouvrables). */
  rsdNewLicenceStandardDays: 270,
  /** QO-39 : toutes les substances listées dès le dépôt (avertissement contournable avec motif). */
  rsdAllSubstancesAtFiling: true,
  /** QO-39 : avis de l'art. 26 du RSD au moins 30 j avant. */
  rsdNewProductNoticeDays: 30,
  /** QO-43 : une modification de la LEPP **par produit** contrôlé ajouté. */
  delAmendmentPerProduct: true,
  /** QO-43 : avis d'activité stérile au moins 60 j avant (`M5_STERILE_ACTIVITY_NOTICE_60D`). */
  sterileNoticeDays: 60,
  /** QO-44 : norme « Administratif » = 45 j au total (et non 45 + 45). */
  adminStandardTotalDays: 45,
  /** QO-44 : avis annuel de drogue au 15 août (et non « avant le 1er octobre »). */
  annualDrugNotification: { month: 8, day: 15 },
  /** QO-44 : aucune réduction PME présumée pour une demande de DIN de la division 1. */
  smeReductionForDinDiv1: false,
  /** QO-47 : RAMQ en mode manuel par défaut (lecture automatisée non confirmée). */
  ramqManualMode: true,
  /** QO-48 : paliers de la page APP ; « 55 % après 3 mois » non appliqué sans confirmation. */
  pcpaApplyFiftyFiveAfterThreeMonths: false,
  /** QO-57 : connecteurs désactivés par défaut (aucun appel réseau sans activation). */
  connectorsEnabledByDefault: false,
  /** QO-67 : résumé par modèle de langue désactivé. */
  llmSummary: false,
} as const;

/** Lecture des indicateurs booléens avec repli sur la valeur prudente du manifeste. */
export class M5Flags {
  constructor(private readonly settings?: Pick<SettingsService, 'flag'>) {}

  /** Valeur prudente déclarée au manifeste. */
  static prudentDefault(name: M5FlagName): boolean {
    const def = M5_FEATURE_FLAGS.find((f) => f.specName === name);
    if (!def) throw new Error(`indicateur M5 inconnu : ${name}`);
    return Boolean(def.prudentDefault);
  }

  /** Clé M0 (`m5.<nom>`). */
  static key(name: M5FlagName): string {
    return `m5.${name.slice('M5_'.length).toLowerCase()}`;
  }

  async get(name: M5FlagName): Promise<boolean> {
    if (!this.settings) return M5Flags.prudentDefault(name);
    try {
      return await this.settings.flag(M5Flags.key(name));
    } catch {
      return M5Flags.prudentDefault(name);
    }
  }
}
