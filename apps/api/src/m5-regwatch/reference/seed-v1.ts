/**
 * Référentiel initial des frais et des normes de service (version 1, spec M5 §5.6 ; REQ-M5-003,
 * -004, -010, -011, -012, -016, -017). Montants **publics** (arrêtés sur les prix, pages de Santé
 * Canada consultées le 28 nov. 2026 selon la spec) : aucune donnée financière de Biomed.
 *
 * Chaque ligne est chargée comme **proposition** (`to_confirm`) et n'est utilisée qu'après la
 * vérification par une 2e personne (REQ-M5-028). Les valeurs « à confirmer » portent la valeur
 * prudente de la question ouverte citée (QO-39 : 270 j civils ; QO-44 : « Administratif » 45 j au
 * total ; aucune réduction PME présumée pour une demande de DIN, norme d'étiquetage).
 *
 * @packageDocumentation
 */
import { M5_PRUDENT } from '../common/flags.js';

/** Unité d'un frais. */
export type FeeUnit =
  | 'per_submission'
  | 'per_din_year'
  | 'per_installation'
  | 'per_building_year'
  | 'per_certificate'
  | 'none';

/** Ligne de frais (deux dates d'effet : 2026-04-01 et 2027-04-01). */
export interface FeeSeed {
  code: string;
  labelFr: string;
  labelEn: string;
  amounts: { from: string; cad: number }[];
  unit: FeeUnit;
  smeReductionPct: number;
  creditIfStdMissed: number;
  billingTrigger?: string;
  payableDays?: number;
  sourceUrl: string;
  verification: 'confirmed' | 'to_confirm';
}

const FX =
  'https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/examen-medicaments-pharmaceutiques-financement-frais-medicaments-produits.html';
const FL =
  'https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/licence-etablissement-medicaments-financement-frais-medicaments-produits-sante.html';
const RTS =
  'https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/financement-frais/frais-egard-medicaments-usage-humain-instruments-medicaux/droit-vendre-medicaments-financement-frais-medicaments-produits-sante.html';
const NR =
  'https://www.canada.ca/fr/sante-canada/services/medicaments-produits-sante/medicaments/demandes-presentations/lignes-directrices/gestion-presentations-demandes-drogue/normes-rendement.html';
const NSL =
  'https://www.canada.ca/en/health-canada/corporate/about-health-canada/legislation-guidelines/acts-regulations/service-standards-high-volume-regulatory-authorizations/service-standard-issuance-new-dealer-licence-controlled-substances.html';
const OCS_POLICY =
  'https://www.canada.ca/fr/sante-canada/services/preoccupations-liees-sante/substances-controlees-precurseurs-chimiques/substances-controlees/homologation-trousses-essai/licence-distributeur-drogues-substances-controlees.html';
const GUI0127 =
  'https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/establishment-licences/directives-guidance-documents-policies/management-applications-performance-drug-establishment-licences-0127/document.html';
const INESSS =
  'https://www.inesss.qc.ca/thematiques/medicaments/rendez-vous-des-fabricants/tarification.html';

const two = (a: number, b: number) => [
  { from: '2026-04-01', cad: a },
  { from: '2027-04-01', cad: b },
];

/** Frais (§5.6). */
export const FEE_SEED_V1: readonly FeeSeed[] = [
  {
    code: 'HC_FEE_ADMIN_SUB',
    labelFr: 'Présentation administrative',
    labelEn: 'Administrative submission',
    amounts: two(1020, 1049),
    unit: 'per_submission',
    smeReductionPct: 50,
    creditIfStdMissed: 25,
    billingTrigger: 'decision',
    sourceUrl: FX,
    verification: 'confirmed',
  },
  // Réduction PME « à confirmer » (§5.6) : aucune réduction présumée (QO-44).
  {
    code: 'HC_FEE_DIN_LABEL_STD',
    labelFr: 'Demande de DIN, norme d’étiquetage',
    labelEn: 'DIN application, labelling standard',
    amounts: two(1945, 2000),
    unit: 'per_submission',
    smeReductionPct: M5_PRUDENT.smeReductionForDinDiv1 ? 50 : 0,
    creditIfStdMissed: 25,
    billingTrigger: 'decision',
    sourceUrl: FX,
    verification: 'to_confirm',
  },
  {
    code: 'HC_FEE_LABEL_ONLY',
    labelFr: 'Étiquetage seulement',
    labelEn: 'Labelling only',
    amounts: two(6436, 6617),
    unit: 'per_submission',
    smeReductionPct: 50,
    creditIfStdMissed: 25,
    billingTrigger: 'decision',
    sourceUrl: FX,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_ANDS_COMP',
    labelFr: 'PADN, études comparatives',
    labelEn: 'ANDS, comparative studies',
    amounts: two(71953, 73968),
    unit: 'per_submission',
    smeReductionPct: 50,
    creditIfStdMissed: 25,
    billingTrigger: 'decision',
    sourceUrl: FX,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_ANDS_CMC',
    labelFr: 'PADN, chimie et fabrication seulement',
    labelEn: 'ANDS, chemistry and manufacturing only',
    amounts: two(44269, 45509),
    unit: 'per_submission',
    smeReductionPct: 50,
    creditIfStdMissed: 25,
    billingTrigger: 'decision',
    sourceUrl: FX,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_RTS_RX',
    labelFr: 'Droit de vendre (ordonnance)',
    labelEn: 'Right to sell (prescription)',
    amounts: two(5626, 5784),
    unit: 'per_din_year',
    smeReductionPct: 25,
    creditIfStdMissed: 0,
    billingTrigger: 'oct1',
    payableDays: 30,
    sourceUrl: RTS,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_IMPORT',
    labelFr: 'LEPP, importation',
    labelEn: 'DEL, importation',
    amounts: two(38916, 40006),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_DISTRIB',
    labelFr: 'LEPP, distribution',
    labelEn: 'DEL, distribution',
    amounts: two(19864, 20421),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_WHOLESALE',
    labelFr: 'LEPP, vente en gros',
    labelEn: 'DEL, wholesale',
    amounts: two(11592, 11917),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_STERILE',
    labelFr: 'LEPP, fabrication stérile',
    labelEn: 'DEL, sterile fabrication',
    amounts: two(50401, 51813),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_NONSTERILE',
    labelFr: 'LEPP, fabrication non stérile',
    labelEn: 'DEL, non-sterile fabrication',
    amounts: two(37365, 38412),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_PACKLABEL',
    labelFr: 'LEPP, emballage-étiquetage',
    labelEn: 'DEL, packaging-labelling',
    amounts: two(7286, 7491),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_TESTING',
    labelFr: 'LEPP, analyse',
    labelEn: 'DEL, testing',
    amounts: two(6014, 6183),
    unit: 'per_installation',
    smeReductionPct: 25,
    creditIfStdMissed: 25,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_DEL_FOREIGN',
    labelFr: 'LEPP, bâtiment étranger',
    labelEn: 'DEL, foreign building',
    amounts: two(1107, 1138),
    unit: 'per_building_year',
    smeReductionPct: 25,
    creditIfStdMissed: 0,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'HC_FEE_CPP',
    labelFr: 'Certificat de produit pharmaceutique',
    labelEn: 'Certificate of pharmaceutical product',
    amounts: two(105, 108),
    unit: 'per_certificate',
    smeReductionPct: 0,
    creditIfStdMissed: 0,
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'OCS_FEE_LICENCE',
    labelFr: 'Licence de distributeur autorisé',
    labelEn: 'Dealer licence',
    amounts: two(6078, 6200),
    unit: 'per_installation',
    smeReductionPct: 0,
    creditIfStdMissed: 25,
    billingTrigger: 'submission',
    sourceUrl: FL,
    verification: 'confirmed',
  },
  {
    code: 'OCS_FEE_PERMIT',
    labelFr: 'Permis, modification',
    labelEn: 'Permit, amendment',
    amounts: two(0, 0),
    unit: 'none',
    smeReductionPct: 0,
    creditIfStdMissed: 0,
    sourceUrl: OCS_POLICY,
    verification: 'confirmed',
  },
  {
    code: 'INESSS_FEE_MULTISOURCE',
    labelFr: 'INESSS, générique (indications déjà inscrites)',
    labelEn: 'INESSS, generic (indications already listed)',
    amounts: [{ from: '2026-04-01', cad: 0 }],
    unit: 'per_submission',
    smeReductionPct: 0,
    creditIfStdMissed: 0,
    sourceUrl: INESSS,
    verification: 'confirmed',
  },
  {
    code: 'INESSS_FEE_NEW_STRENGTH',
    labelFr: 'INESSS, nouvelle teneur ou forme',
    labelEn: 'INESSS, new strength or form',
    amounts: [{ from: '2026-04-01', cad: 10542 }],
    unit: 'per_submission',
    smeReductionPct: 0,
    creditIfStdMissed: 0,
    sourceUrl: INESSS,
    verification: 'confirmed',
  },
];

/** Ligne de norme de service. */
export interface StandardSeed {
  code: string;
  authority: string;
  labelFr: string;
  labelEn: string;
  segments: { name: string; days: number }[];
  startEvent: 'acknowledged' | 'complete_application' | 'submitted' | 'received';
  clockStopAllowed: boolean;
  performanceTargetPct?: number;
  lastPublishedPerf?: string;
  sourceUrl: string;
  verification: 'confirmed' | 'to_confirm';
}

/** Normes de service (§5.6). Les normes « aucune norme publiée » (APP, INESSS, RAMQ) sont absentes. */
export const STANDARD_SEED_V1: readonly StandardSeed[] = [
  // QO-44 : découpage « 45 j ou 45 + 45 » à confirmer ; valeur prudente : 45 j au total.
  {
    code: 'HC_ADMIN_45',
    authority: 'HC_PDD',
    labelFr: 'Administratif : examen préliminaire administratif',
    labelEn: 'Administrative: administrative pre-screening',
    segments: [{ name: 'EPA', days: M5_PRUDENT.adminStandardTotalDays }],
    startEvent: 'acknowledged',
    clockStopAllowed: true,
    sourceUrl: NR,
    verification: 'to_confirm',
  },
  {
    code: 'HC_DIN_ADMIN_45',
    authority: 'HC_PDD',
    labelFr: 'DDIN administratif',
    labelEn: 'DIN application, administrative',
    segments: [{ name: 'EPA', days: 45 }],
    startEvent: 'acknowledged',
    clockStopAllowed: true,
    sourceUrl: NR,
    verification: 'confirmed',
  },
  {
    code: 'HC_DIN_LABEL_ONLY',
    authority: 'HC_PDD',
    labelFr: 'DDIN étiquetage seulement',
    labelEn: 'DIN application, labelling only',
    segments: [
      { name: 'EP1', days: 45 },
      { name: 'Examen 1', days: 120 },
    ],
    startEvent: 'acknowledged',
    clockStopAllowed: true,
    sourceUrl: NR,
    verification: 'confirmed',
  },
  {
    code: 'HC_DIN_LABEL_STD',
    authority: 'HC_PDD',
    labelFr: 'DDIN norme d’étiquetage',
    labelEn: 'DIN application, labelling standard',
    segments: [
      { name: 'EP1', days: 60 },
      { name: 'Examen 1', days: 60 },
    ],
    startEvent: 'acknowledged',
    clockStopAllowed: true,
    sourceUrl: NR,
    verification: 'confirmed',
  },
  {
    code: 'HC_ANDS',
    authority: 'HC_PDD',
    labelFr: 'PADN',
    labelEn: 'ANDS',
    segments: [
      { name: 'EP1', days: 45 },
      { name: 'Examen 1', days: 180 },
    ],
    startEvent: 'acknowledged',
    clockStopAllowed: true,
    sourceUrl: NR,
    verification: 'confirmed',
  },
  // QO-39 : 270 jours **civils** (et non 30 jours ouvrables des métadonnées).
  {
    code: 'OCS_NEW_LICENCE_270',
    authority: 'HC_OCS',
    labelFr: 'Nouvelle licence de distributeur autorisé',
    labelEn: 'New dealer licence',
    segments: [
      { name: 'Présélection', days: 7 },
      { name: 'Examen', days: M5_PRUDENT.rsdNewLicenceStandardDays - 21 },
      { name: 'Décision', days: 7 },
      { name: 'Délivrance', days: 7 },
    ],
    startEvent: 'complete_application',
    clockStopAllowed: true,
    performanceTargetPct: 90,
    lastPublishedPerf: '87 % (2020-2021)',
    sourceUrl: NSL,
    verification: 'to_confirm',
  },
  {
    code: 'OCS_RENEWAL_90',
    authority: 'HC_OCS',
    labelFr: 'Renouvellement de licence',
    labelEn: 'Licence renewal',
    segments: [{ name: 'Examen', days: 90 }],
    startEvent: 'complete_application',
    clockStopAllowed: true,
    sourceUrl: OCS_POLICY,
    verification: 'confirmed',
  },
  {
    code: 'OCS_AMENDMENT_45',
    authority: 'HC_OCS',
    labelFr: 'Modification de licence',
    labelEn: 'Licence amendment',
    segments: [{ name: 'Examen', days: 45 }],
    startEvent: 'complete_application',
    clockStopAllowed: true,
    sourceUrl: OCS_POLICY,
    verification: 'confirmed',
  },
  {
    code: 'OCS_PERSONNEL_45',
    authority: 'HC_OCS',
    labelFr: 'Changement de personnel',
    labelEn: 'Personnel change',
    segments: [{ name: 'Examen', days: 45 }],
    startEvent: 'complete_application',
    clockStopAllowed: true,
    sourceUrl: OCS_POLICY,
    verification: 'confirmed',
  },
  {
    code: 'OCS_PERMIT_45',
    authority: 'HC_OCS',
    labelFr: 'Permis d’importation ou d’exportation',
    labelEn: 'Import or export permit',
    segments: [
      { name: 'Présélection', days: 5 },
      { name: 'Examen', days: 30 },
      { name: 'Décision', days: 5 },
      { name: 'Délivrance', days: 5 },
    ],
    startEvent: 'complete_application',
    clockStopAllowed: true,
    sourceUrl: OCS_POLICY,
    verification: 'confirmed',
  },
  {
    code: 'DEL_250',
    authority: 'HC_ROEB',
    labelFr: 'LEPP : examen de la demande',
    labelEn: 'DEL: application review',
    segments: [{ name: 'Examen', days: 250 }],
    startEvent: 'received',
    clockStopAllowed: true,
    sourceUrl: GUI0127,
    verification: 'confirmed',
  },
];

/** Norme et frais par défaut d'un sous-type d'autorisation (création, §5.3). */
export const SUBTYPE_REFERENCE: Readonly<Record<string, { standard?: string; fee?: string }>> = {
  admin_submission_loa: { standard: 'HC_ADMIN_45', fee: 'HC_FEE_ADMIN_SUB' },
  din_application_div1: { standard: 'HC_DIN_LABEL_STD', fee: 'HC_FEE_DIN_LABEL_STD' },
  ands: { standard: 'HC_ANDS', fee: 'HC_FEE_ANDS_COMP' },
  rsd_dealer_licence: { standard: 'OCS_NEW_LICENCE_270', fee: 'OCS_FEE_LICENCE' },
  rsd_licence_amendment: { standard: 'OCS_AMENDMENT_45', fee: 'OCS_FEE_PERMIT' },
  rsd_licence_renewal: { standard: 'OCS_RENEWAL_90', fee: 'OCS_FEE_LICENCE' },
  rsd_personnel_change: { standard: 'OCS_PERSONNEL_45', fee: 'OCS_FEE_PERMIT' },
  del_amendment: { standard: 'DEL_250' },
  del_foreign_building: { fee: 'HC_FEE_DEL_FOREIGN' },
  import_permit: { standard: 'OCS_PERMIT_45', fee: 'OCS_FEE_PERMIT' },
  export_permit: { standard: 'OCS_PERMIT_45', fee: 'OCS_FEE_PERMIT' },
  right_to_sell: { fee: 'HC_FEE_RTS_RX' },
  inesss_evaluation: { fee: 'INESSS_FEE_MULTISOURCE' },
};
