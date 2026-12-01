/**
 * Indicateurs de configuration de M4 (CLAUDE.md §7), déclarés au manifeste (`featureFlags`,
 * INT-15), chacun avec sa **valeur prudente** tant qu'aucun changement n'est approuvé. Les
 * références `QO-NN` renvoient à `annexes/QUESTIONS_OUVERTES.md` ; `P-14` aux prérequis externes
 * (03 §9). Les jours ouvrables suivent les flags du moteur `deadlines.business_days.<RULE_CODE>`
 * (QO-41, QO-42 : comptés en jours civils par défaut).
 *
 * @packageDocumentation
 */
import type { RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Indicateur de M4 (clé `m4.<domaine>.<nom>`). */
export interface M4FeatureFlagDef extends FeatureFlagDef {
  /** Nom court utilisé par le code (`M4FlagName`). */
  name: M4FlagName;
}

/** Noms des indicateurs de M4. */
export type M4FlagName =
  | 'RSD_DAY0_FROM_AGENT_DISCOVERY'
  | 'RSD_TREAT_UNDETERMINED_AS_THEFT'
  | 'RSD_WET_INK_DESTRUCTION'
  | 'RSD_WRITTEN_ORDER_REQUIRED'
  | 'RSD_MONTHLY_FORMATS'
  | 'RSD_MONTHLY_UNITS'
  | 'RSD_EXPLAINED_LOSS_THRESHOLD_ZERO'
  | 'SHORTAGE_DAY0_FROM_SIGNAL'
  | 'RECALL_FRM0356_BIOMED_TEMPLATE'
  | 'RECALL_TYPE1_PHONE_NOTICE'
  | 'DESTINATIONS_BOTH_KNOWN_ADDRESSES'
  | 'REAL_SEND_ENABLED';

const flag = (
  name: M4FlagName,
  key: string,
  prudentDefault: boolean | string,
  approverRole: RoleCode,
  rationale: string,
  openQuestion?: string,
): M4FeatureFlagDef => ({
  name,
  key,
  prudentDefault,
  descriptionKey: `m4.flags.${key.slice(3)}`,
  approverRole,
  rationale,
  ...(openQuestion ? { openQuestion } : {}),
});

/** Indicateurs de M4 et leurs valeurs prudentes. */
export const M4_FEATURE_FLAGS: readonly M4FeatureFlagDef[] = [
  flag(
    'RSD_DAY0_FROM_AGENT_DISCOVERY',
    'm4.rsd.day0_from_agent_discovery',
    true,
    'qp_rsd',
    'jour 0 des art. 68 = découverte par le mandataire si elle est antérieure (délai le plus court)',
    'QO-34',
  ),
  flag(
    'RSD_TREAT_UNDETERMINED_AS_THEFT',
    'm4.rsd.treat_undetermined_as_theft',
    true,
    'qp_rsd',
    'tant que la nature n’est pas établie, les échéances police 24 h et ministre 72 h courent',
  ),
  flag(
    'RSD_WET_INK_DESTRUCTION',
    'm4.rsd.wet_ink_destruction',
    true,
    'qp_rsd',
    'signature manuscrite numérisée exigée en plus de l’e-signature (déclaration, commande écrite)',
    'QO-33',
  ),
  flag(
    'RSD_WRITTEN_ORDER_REQUIRED',
    'm4.rsd.written_order_required',
    true,
    'qp_rsd',
    'commande écrite de Biomed obligatoire pour tout retour de substance désignée',
    'QO-36',
  ),
  flag(
    'RSD_MONTHLY_FORMATS',
    'm4.rsd.monthly_report_formats',
    'xlsx+pdf',
    'qp_rsd',
    'rapport mensuel produit en XLSX et en PDF',
    'QO-35',
  ),
  flag(
    'RSD_MONTHLY_UNITS',
    'm4.rsd.monthly_report_units',
    'units+mg',
    'qp_rsd',
    'quantités du rapport mensuel en unités et en mg',
    'QO-35',
  ),
  flag(
    'RSD_EXPLAINED_LOSS_THRESHOLD_ZERO',
    'm4.rsd.explained_loss_threshold_zero',
    true,
    'qp_rsd',
    'seuil de perte explicable = 0 : toute perte est traitée comme inexpliquée',
    'QO-64',
  ),
  flag(
    'SHORTAGE_DAY0_FROM_SIGNAL',
    'm4.shortage.day0_from_signal',
    true,
    'regulatory_affairs',
    'jour 0 d’une pénurie prévue = date du signal interne',
    'QO-45',
  ),
  flag(
    'RECALL_FRM0356_BIOMED_TEMPLATE',
    'm4.recall.frm0356_biomed_template',
    true,
    'qa',
    'FRM-0356 depuis le gabarit Biomed (annexe de données) en attendant le formulaire officiel (P-14)',
  ),
  flag(
    'RECALL_TYPE1_PHONE_NOTICE',
    'm4.recall.type1_phone_notice',
    true,
    'qa',
    'appel téléphonique à Santé Canada consigné pour un rappel de type I',
    'QO-41',
  ),
  flag(
    'DESTINATIONS_BOTH_KNOWN_ADDRESSES',
    'm4.destinations.both_known_addresses',
    true,
    'qp_rsd',
    'envoi aux deux adresses connues du BSC tant que l’adresse à jour n’est pas confirmée',
    'QO-32',
  ),
  flag(
    'REAL_SEND_ENABLED',
    'm4.destinations.real_send_enabled',
    false,
    'admin_system',
    'aucun envoi réel : les transmissions partent en mode paquet par M6',
  ),
];

/** Indicateur de M4 par nom. */
export function m4FeatureFlag(name: M4FlagName): M4FeatureFlagDef {
  const f = M4_FEATURE_FLAGS.find((x) => x.name === name);
  if (!f) throw new Error(`indicateur M4 inconnu : ${name}`);
  return f;
}
