/**
 * Catalogue des indicateurs de M8 (`M8_statistiques.md` §9, lot M8-03) : KPI-M8-001 à 055.
 *
 * Chaque indicateur porte sa **définition écrite** (formule, source, période, exclusions, unité,
 * propriétaire ; FR et EN, REQ-M8-003), son **expression machine** ({@link M8Expr}) et la
 * **valeur attendue** sur le jeu fixe `packages/db/seed/m8/fixture-kpi` (REQ-M8-004) pour la
 * période 2027-01-01 → 2027-02-28 (granularité mensuelle ; une valeur par mois). Une valeur
 * `null` signifie « non disponible » (jamais un chiffre estimé sans donnée, REQ-M8-011).
 *
 * Version 1 de chaque définition : à approuver par la QA (signature `approved`) avant
 * publication ; tant qu'aucune version n'est approuvée en base, l'API la publie comme
 * « proposée » (`status: draft`) et refuse de la figer dans un instantané (§3).
 *
 * @packageDocumentation
 */
import type { RoleCode } from '../authz.js';
import type { M8Dashboard, M8PeriodKind, M8SourceKind, M8Unit } from './enums.js';
import type { M8Expr } from './expression.js';

/** Texte bilingue. */
export interface M8Bilingual {
  fr: string;
  en: string;
}

/** Lien de passage au détail vers l'écran du module source (REQ-M8-006). */
export interface M8DrilldownDef {
  module: 'm0' | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';
  /** Chemin relatif à `/[locale]` (le module applique son propre contrôle d'accès). */
  path: string;
}

/** Définition d'un indicateur (version du catalogue). */
export interface M8MetricDefinitionDef {
  code: string;
  version: number;
  title: M8Bilingual;
  formula: M8Bilingual;
  source: M8Bilingual;
  sourceKind: M8SourceKind;
  /** Faits, endpoints ou événements lus. */
  sourceRefs: string[];
  periodKind: M8PeriodKind;
  exclusions: M8Bilingual;
  unit: M8Unit;
  /** Filtres applicables (§7). */
  dimensions: string[];
  ownerRole: RoleCode;
  dashboard: M8Dashboard;
  /** Section de l'écran (ex. `e1a`). */
  section: string;
  expr: M8Expr;
  /** Méthode et limites (REQ-M8-011). */
  method?: M8Bilingual;
  drilldown?: M8DrilldownDef;
  /** Jeu fixe et valeurs attendues (REQ-M8-004). */
  fixture: { ref: string; expected: Record<string, (number | null)[]> };
}

/** Référence du jeu fixe. */
export const M8_FIXTURE_REF = 'packages/db/seed/m8/fixture-kpi@1';
/** Période du jeu fixe. */
export const M8_FIXTURE_PERIOD = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
} as const;

const PRODUCT_DIMS = ['productId', 'presentationId', 'substanceId'];
const fx = (expected: Record<string, (number | null)[]>) => ({ ref: M8_FIXTURE_REF, expected });
const t = (fr: string, en: string): M8Bilingual => ({ fr, en });

const CASES = 'm1.cases';
const casesWhere = { nullified: false, duplicate: false } as const;
const cases = (where: Record<string, unknown> = {}): M8Expr => ({
  op: 'sum',
  fact: CASES,
  where: { ...casesWhere, ...(where as Record<string, never>) },
});
const CASE_EXCL = t(
  'Cas annulés (`nullified`) et doublons confirmés ; seule la version initiale compte (date du jour 0).',
  'Nullified cases and confirmed duplicates; only the initial version counts (day 0 date).',
);
const M1_SRC = t('M1, API agrégée des cas (`/m1/aggregate/cases`)', 'M1 aggregate cases API');
const toM1: M8DrilldownDef = { module: 'm1', path: '/cases' };

/** Catalogue (version 1). */
export const M8_METRIC_CATALOGUE: readonly M8MetricDefinitionDef[] = [
  {
    code: 'KPI-M8-001',
    version: 1,
    title: t('Cas d’EI reçus', 'Adverse event cases received'),
    formula: t(
      'Nombre de cas (version initiale) dont le jour 0 tombe dans l’intervalle.',
      'Number of cases (initial version) whose day 0 falls in the interval.',
    ),
    source: M1_SRC,
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES],
    periodKind: 'month',
    exclusions: CASE_EXCL,
    unit: 'count',
    dimensions: PRODUCT_DIMS,
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    expr: cases(),
    drilldown: toM1,
    fixture: fx({ value: [4, 2] }),
  },
  {
    code: 'KPI-M8-002',
    version: 1,
    title: t('Cas graves et non graves', 'Serious and non-serious cases'),
    formula: t(
      'Ventilation de KPI-M8-001 par gravité (critères E2B).',
      'KPI-M8-001 broken down by seriousness (E2B criteria).',
    ),
    source: M1_SRC,
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES],
    periodKind: 'month',
    exclusions: CASE_EXCL,
    unit: 'count',
    dimensions: PRODUCT_DIMS,
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    expr: { op: 'breakdown', by: 'seriousness', keys: ['serious', 'non_serious'], expr: cases() },
    drilldown: toM1,
    fixture: fx({ serious: [3, 1], non_serious: [1, 1] }),
  },
  {
    code: 'KPI-M8-003',
    version: 1,
    title: t('Cas graves inattendus', 'Serious unexpected cases'),
    formula: t(
      'Cas de KPI-M8-001 graves et inattendus selon l’information de référence en vigueur au jour 0.',
      'KPI-M8-001 cases that are serious and unexpected per the reference safety information in force at day 0.',
    ),
    source: M1_SRC,
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES],
    periodKind: 'month',
    exclusions: CASE_EXCL,
    unit: 'count',
    dimensions: PRODUCT_DIMS,
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    expr: cases({ seriousness: 'serious', expectedness: 'unexpected' }),
    drilldown: toM1,
    fixture: fx({ value: [2, 0] }),
  },
  {
    code: 'KPI-M8-004',
    version: 1,
    title: t('Cas par source et par pays', 'Cases by source and country'),
    formula: t(
      'Ventilation de KPI-M8-001 par type de source (C.1.3) et par pays de survenue ; ventilation SOC/PT par l’API (version MedDRA affichée).',
      'KPI-M8-001 broken down by source type (C.1.3) and country of occurrence; SOC/PT breakdown via the API (MedDRA version shown).',
    ),
    source: M1_SRC,
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES],
    periodKind: 'month',
    exclusions: CASE_EXCL,
    unit: 'count',
    dimensions: PRODUCT_DIMS,
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    expr: {
      op: 'multi',
      parts: [
        { key: 'source', expr: { op: 'breakdown', by: 'sourceType', expr: cases() } },
        { key: 'country', expr: { op: 'breakdown', by: 'country', expr: cases() } },
      ],
    },
    drilldown: toM1,
    fixture: fx({
      'source:literature': [1, 0],
      'source:spontaneous': [3, 1],
      'source:study': [0, 1],
      'country:CA': [3, 1],
      'country:FR': [0, 1],
      'country:US': [1, 0],
    }),
  },
  {
    code: 'KPI-M8-005',
    version: 1,
    title: t('Situations spéciales', 'Special situations'),
    formula: t(
      'Cas de KPI-M8-001 portant au moins une situation spéciale : abus, mésusage, dépendance, surdose, erreur de médication, détournement, manque d’efficacité.',
      'KPI-M8-001 cases with at least one special situation: abuse, misuse, dependence, overdose, medication error, diversion, lack of efficacy.',
    ),
    source: M1_SRC,
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES],
    periodKind: 'month',
    exclusions: CASE_EXCL,
    unit: 'count',
    dimensions: PRODUCT_DIMS,
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    expr: cases({ specialSituations: { nonEmpty: true } }),
    drilldown: toM1,
    fixture: fx({ value: [1, 1] }),
  },
  {
    code: 'KPI-M8-006',
    version: 1,
    title: t(
      'Taux de déclaration pour 1 000 unités vendues',
      'Reporting rate per 1,000 units sold',
    ),
    formula: t(
      'KPI-M8-001 ÷ unités vendues dans l’intervalle (mouvements `sale` de M4, hors échantillons) × 1 000.',
      'KPI-M8-001 ÷ units sold in the interval (M4 `sale` movements, samples excluded) × 1,000.',
    ),
    source: t(
      'M1 (cas) et M4 (ventes importées, §11.3)',
      'M1 (cases) and M4 (imported sales, §11.3)',
    ),
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES, 'm4.sales'],
    periodKind: 'month',
    exclusions: t(
      'Cas exclus de KPI-M8-001 ; intervalle sans vente : « non disponible ».',
      'Cases excluded from KPI-M8-001; interval without sales: “not available”.',
    ),
    unit: 'rate_per_1000',
    dimensions: ['presentationId'],
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    method: t(
      'Ventes brutes de l’ERP (import M4) ; ne mesure pas l’exposition des patients.',
      'Gross ERP sales (M4 import); does not measure patient exposure.',
    ),
    expr: {
      op: 'ratio',
      num: cases(),
      den: { op: 'sum', fact: 'm4.sales', useSum: true },
      scale: 1000,
    },
    fixture: fx({ value: [1.333333, 2] }),
  },
  {
    code: 'KPI-M8-007',
    version: 1,
    title: t('Taux pour 1 000 patients-années', 'Rate per 1,000 patient-years'),
    formula: t(
      'KPI-M8-001 ÷ patients-années du jeu d’exposition validé (M2-05) couvrant tout l’intervalle, au prorata des jours × 1 000.',
      'KPI-M8-001 ÷ patient-years of the validated exposure dataset (M2-05) covering the whole interval, prorated by days × 1,000.',
    ),
    source: t('M1 (cas) et M2 (jeux d’exposition)', 'M1 (cases) and M2 (exposure datasets)'),
    sourceKind: 'aggregate_api',
    sourceRefs: [CASES, 'm2.exposure'],
    periodKind: 'month',
    exclusions: t(
      'Jeu d’exposition absent ou non validé : « non disponible » (QO-M8-04).',
      'Missing or unvalidated exposure dataset: “not available” (QO-M8-04).',
    ),
    unit: 'rate_per_1000',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1a',
    method: t(
      'Exposition : source, méthode et DDD du jeu M2-05 ; répartition uniforme sur la période du jeu.',
      'Exposure: source, method and DDD of the M2-05 dataset; uniform distribution over the dataset period.',
    ),
    expr: { op: 'exposure_rate', cases: cases(), exposure: 'm2.exposure', scale: 1000 },
    fixture: fx({ value: [15.225806, 8.428571] }),
  },
  {
    code: 'KPI-M8-010',
    version: 1,
    title: t('Signaux ouverts et fermés', 'Open and closed signals'),
    formula: t(
      'Signaux validés ouverts à la fin de l’intervalle ; signaux fermés dans l’intervalle ; signaux non validés ouverts comptés à part.',
      'Validated signals open at the end of the interval; signals closed in the interval; open non-validated signals counted separately.',
    ),
    source: t(
      'Projection des événements `safety.signal.*` (M2)',
      'Projection of `safety.signal.*` events (M2)',
    ),
    sourceKind: 'event_projection',
    sourceRefs: ['state.signal'],
    periodKind: 'month',
    exclusions: t(
      'Signaux non validés comptés à part.',
      'Non-validated signals counted separately.',
    ),
    unit: 'count',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1b',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'open_validated',
          expr: { op: 'open_at_end', fact: 'state.signal', where: { validated: true } },
        },
        { key: 'closed', expr: { op: 'sum', fact: 'state.signal', on: 'until' } },
        {
          key: 'open_not_validated',
          expr: { op: 'open_at_end', fact: 'state.signal', where: { validated: false } },
        },
      ],
    },
    drilldown: { module: 'm2', path: '/safety/signals' },
    fixture: fx({ open_validated: [2, 1], closed: [1, 1], open_not_validated: [0, 1] }),
  },
  {
    code: 'KPI-M8-011',
    version: 1,
    title: t('Mesures étrangères détectées et notifiées', 'Foreign actions detected and notified'),
    formula: t(
      'Mesures détectées (date de connaissance) ; mesures notifiées à Santé Canada (date d’envoi) ; délai médian connaissance → notification (jours civils).',
      'Actions detected (awareness date); actions notified to Health Canada (sent date); median awareness → notification delay (calendar days).',
    ),
    source: t('M2, API d’agrégats des mesures étrangères', 'M2 foreign-actions aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m2.foreign_actions'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1b',
    expr: {
      op: 'multi',
      parts: [
        { key: 'detected', expr: { op: 'sum', fact: 'm2.foreign_actions' } },
        {
          key: 'notified',
          expr: { op: 'sum', fact: 'm2.foreign_actions', on: 'notifiedDay' },
        },
        {
          key: 'median_delay_days',
          expr: {
            op: 'median',
            fact: 'm2.foreign_actions',
            measure: 'delayDays',
            on: 'notifiedDay',
          },
        },
      ],
    },
    drilldown: { module: 'm2', path: '/safety/foreign-actions' },
    fixture: fx({ detected: [2, 1], notified: [1, 1], median_delay_days: [2, 13] }),
  },
  {
    code: 'KPI-M8-012',
    version: 1,
    title: t('Communications sur les risques diffusées', 'Risk communications disseminated'),
    formula: t(
      'Nombre de communications diffusées dans l’intervalle (événement `safety.risk_communication.disseminated`).',
      'Number of communications disseminated in the interval (`safety.risk_communication.disseminated` event).',
    ),
    source: t('Projection des événements de M2', 'Projection of M2 events'),
    sourceKind: 'event_projection',
    sourceRefs: ['ev.safety.risk_communication.disseminated'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'products',
    section: 'e1b',
    expr: { op: 'sum', fact: 'ev.safety.risk_communication.disseminated' },
    fixture: fx({ value: [0, 1] }),
  },
  {
    code: 'KPI-M8-020',
    version: 1,
    title: t('Plaintes qualité', 'Quality complaints'),
    formula: t(
      'Plaintes reçues et closes dans l’intervalle ; plaintes ouvertes à la fin de l’intervalle.',
      'Complaints received and closed in the interval; complaints open at the end of the interval.',
    ),
    source: t('M4, API d’agrégats des plaintes', 'M4 complaints aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m4.complaints'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: ['presentationId'],
    ownerRole: 'qa',
    dashboard: 'products',
    section: 'e1c',
    expr: {
      op: 'multi',
      parts: [
        { key: 'received', expr: { op: 'sum', fact: 'm4.complaints' } },
        { key: 'closed', expr: { op: 'sum', fact: 'm4.complaints', on: 'until' } },
        { key: 'open_at_end', expr: { op: 'open_at_end', fact: 'm4.complaints' } },
      ],
    },
    drilldown: { module: 'm4', path: '/supply/complaints' },
    fixture: fx({ received: [2, 1], closed: [1, 2], open_at_end: [2, 1] }),
  },
  {
    code: 'KPI-M8-021',
    version: 1,
    title: t('Rappels par classe', 'Recalls by class'),
    formula: t(
      'Rappels décidés dans l’intervalle, par classe de risque (I, II, III).',
      'Recalls decided in the interval, by risk class (I, II, III).',
    ),
    source: t('M4, API d’agrégats des rappels', 'M4 recalls aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m4.recalls'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'products',
    section: 'e1c',
    expr: {
      op: 'breakdown',
      by: 'recallClass',
      keys: ['I', 'II', 'III'],
      expr: { op: 'sum', fact: 'm4.recalls' },
    },
    drilldown: { module: 'm4', path: '/supply/recalls' },
    fixture: fx({ I: [0, 1], II: [1, 1], III: [0, 0] }),
  },
  {
    code: 'KPI-M8-022',
    version: 1,
    title: t('Pénuries et cessations', 'Shortages and discontinuations'),
    formula: t(
      'Pénuries confirmées (début) et résolues (fin) dans l’intervalle ; durée médiane des pénuries résolues (jours) ; cessations décidées.',
      'Shortages confirmed (start) and resolved (end) in the interval; median duration of resolved shortages (days); discontinuations decided.',
    ),
    source: t('M4, API d’agrégats des pénuries', 'M4 shortages aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m4.shortages'],
    periodKind: 'month',
    exclusions: t('Pénuries rejetées (`dismissed`).', 'Dismissed shortages.'),
    unit: 'count',
    dimensions: ['presentationId'],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1c',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'confirmed',
          expr: {
            op: 'sum',
            fact: 'm4.shortages',
            where: { kind: 'shortage', status: { ne: 'dismissed' } },
          },
        },
        {
          key: 'resolved',
          expr: {
            op: 'sum',
            fact: 'm4.shortages',
            on: 'until',
            where: { kind: 'shortage', status: { ne: 'dismissed' } },
          },
        },
        {
          key: 'median_duration_days',
          expr: {
            op: 'median',
            fact: 'm4.shortages',
            measure: 'durationDays',
            on: 'until',
            where: { kind: 'shortage', status: { ne: 'dismissed' } },
          },
        },
        {
          key: 'discontinuations',
          expr: { op: 'sum', fact: 'm4.shortages', where: { kind: 'discontinuation' } },
        },
      ],
    },
    drilldown: { module: 'm4', path: '/supply/shortages' },
    fixture: fx({
      confirmed: [1, 1],
      resolved: [0, 1],
      median_duration_days: [null, 30],
      discontinuations: [0, 1],
    }),
  },
  {
    code: 'KPI-M8-023',
    version: 1,
    title: t('Incidents RSD', 'CDSA incidents'),
    formula: t(
      'Incidents détectés dans l’intervalle (jour 0), par type : vols, pertes, écarts d’inventaire.',
      'Incidents detected in the interval (day 0), by type: thefts, losses, inventory discrepancies.',
    ),
    source: t('M4, API d’agrégats des incidents RSD', 'M4 CDSA incidents aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m4.rsd_incidents'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qp_rsd',
    dashboard: 'products',
    section: 'e1c',
    expr: { op: 'breakdown', by: 'type', expr: { op: 'sum', fact: 'm4.rsd_incidents' } },
    drilldown: { module: 'm4', path: '/supply/rsd-incidents' },
    fixture: fx({ explained_loss: [1, 0], inventory_discrepancy: [0, 1], theft: [1, 0] }),
  },
  {
    code: 'KPI-M8-030',
    version: 1,
    title: t('Statut des autorisations', 'Authorization status'),
    formula: t(
      'Autorisations par statut à la fin de l’intervalle (dernière lecture de M5).',
      'Authorizations by status at the end of the interval (latest M5 read).',
    ),
    source: t('M5, API d’agrégats des autorisations', 'M5 authorizations aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m5.authorizations'],
    periodKind: 'at_date',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1d',
    expr: { op: 'breakdown', by: 'status', expr: { op: 'latest', fact: 'm5.authorizations' } },
    drilldown: { module: 'm5', path: '/regwatch/authorizations' },
    fixture: fx({ in_review: [1, 0], issued: [2, 4] }),
  },
  {
    code: 'KPI-M8-031',
    version: 1,
    title: t('Écart jalon prévu / réel', 'Planned vs actual milestone slip'),
    formula: t(
      'Fin réelle − fin prévue (jours civils) des jalons terminés : médiane et maximum, à la fin de l’intervalle.',
      'Actual end − planned end (calendar days) of completed milestones: median and maximum, at the end of the interval.',
    ),
    source: t('M5, API d’agrégats des jalons', 'M5 milestones aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m5.milestones'],
    periodKind: 'at_date',
    exclusions: t('Jalons non commencés.', 'Milestones not started.'),
    unit: 'days',
    dimensions: [],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1d',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'median',
          expr: {
            op: 'latest',
            fact: 'm5.milestones',
            where: { status: { ne: 'not_started' }, slipDays: { notNull: true } },
            value: { median: 'slipDays' },
          },
        },
        {
          key: 'max',
          expr: {
            op: 'latest',
            fact: 'm5.milestones',
            where: { status: { ne: 'not_started' }, slipDays: { notNull: true } },
            value: { max: 'slipDays' },
          },
        },
      ],
    },
    fixture: fx({ median: [2.5, 10], max: [10, 30] }),
  },
  {
    code: 'KPI-M8-032',
    version: 1,
    title: t('Respect des normes de service', 'Service standards met'),
    formula: t(
      'Autorisations décidées dans la norme de service ÷ autorisations décidées dans l’intervalle.',
      'Authorizations decided within the service standard ÷ authorizations decided in the interval.',
    ),
    source: t('M5, API d’agrégats des autorisations', 'M5 authorizations aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m5.authorizations'],
    periodKind: 'quarter',
    exclusions: t(
      'Jours d’arrêt d’horloge (calculés par M5) ; autorisations sans norme.',
      'Clock-stop days (computed by M5); authorizations without a standard.',
    ),
    unit: 'ratio',
    dimensions: [],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1d',
    expr: {
      op: 'ratio',
      num: {
        op: 'sum',
        fact: 'm5.authorizations',
        on: 'decisionDay',
        where: { withinStandard: true },
      },
      den: {
        op: 'sum',
        fact: 'm5.authorizations',
        on: 'decisionDay',
        where: { withinStandard: { in: [true, false] } },
      },
    },
    fixture: fx({ value: [1, 0.5] }),
  },
  {
    code: 'KPI-M8-033',
    version: 1,
    title: t('Frais engagés', 'Fees incurred'),
    formula: t(
      'Somme des frais (CAD) facturés, ou attendus à défaut, à la date de dépôt.',
      'Sum of fees (CAD) invoiced, or expected otherwise, at the filing date.',
    ),
    source: t('M5, API d’agrégats des frais', 'M5 fees aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m5.fees'],
    periodKind: 'year',
    exclusions: t('Aucune.', 'None.'),
    unit: 'cad',
    dimensions: [],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1d',
    expr: { op: 'sum', fact: 'm5.fees', useSum: true },
    fixture: fx({ value: [4500, 0] }),
  },
  {
    code: 'KPI-M8-034',
    version: 1,
    title: t('Marché : ventes, part générique, RAMQ', 'Market: sales, generic share, RAMQ'),
    formula: t(
      'Unités vendues (M4) ; présentations inscrites à la liste de la RAMQ (M5, à la fin de l’intervalle) ; part du segment générique : non disponible.',
      'Units sold (M4); presentations on the RAMQ list (M5, at the end of the interval); generic segment share: not available.',
    ),
    source: t('M4 (ventes) et M5 (marché)', 'M4 (sales) and M5 (market)'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m4.sales', 'm5.market'],
    periodKind: 'month',
    exclusions: t(
      'Échantillons ; part générique sans source de marché (non disponible).',
      'Samples; generic share without a market source (not available).',
    ),
    unit: 'count',
    dimensions: ['presentationId'],
    ownerRole: 'regulatory_affairs',
    dashboard: 'products',
    section: 'e1e',
    expr: {
      op: 'multi',
      parts: [
        { key: 'units_sold', expr: { op: 'sum', fact: 'm4.sales', useSum: true } },
        {
          key: 'ramq_listed',
          expr: {
            op: 'latest',
            fact: 'm5.market',
            where: { type: 'ramq_listing', status: 'active' },
          },
        },
        {
          key: 'generic_share',
          expr: { op: 'unavailable', reasonKey: 'm8.unavailable.generic_share' },
        },
      ],
    },
    fixture: fx({ units_sold: [3000, 1000], ramq_listed: [1, 2], generic_share: [null, null] }),
  },
  {
    code: 'KPI-M8-040',
    version: 1,
    title: t('PNF en vigueur et revue', 'Effective SOPs and review'),
    formula: t(
      'PNF en vigueur ; revue due dans 30 jours ou moins ; revue en retard (à la fin de l’intervalle).',
      'Effective SOPs; review due within 30 days; overdue review (at the end of the interval).',
    ),
    source: t('M7, API d’agrégats des PNF', 'M7 SOPs aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m7.sops'],
    periodKind: 'at_date',
    exclusions: t('PNF retirées.', 'Retired SOPs.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'protocols',
    section: 'e2a',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'effective',
          expr: { op: 'latest', fact: 'm7.sops', where: { status: 'effective' } },
        },
        {
          key: 'review_due_30d',
          expr: {
            op: 'latest',
            fact: 'm7.sops',
            where: { status: 'effective', reviewState: 'due_30d' },
          },
        },
        {
          key: 'review_overdue',
          expr: {
            op: 'latest',
            fact: 'm7.sops',
            where: { status: 'effective', reviewState: 'overdue' },
          },
        },
      ],
    },
    drilldown: { module: 'm7', path: '/quality/sops' },
    fixture: fx({ effective: [3, 3], review_due_30d: [1, 1], review_overdue: [0, 1] }),
  },
  {
    code: 'KPI-M8-041',
    version: 1,
    title: t('Formation', 'Training'),
    formula: t(
      'Assignations complétées ÷ assignations dues ; assignations en retard (à la fin de l’intervalle).',
      'Completed assignments ÷ due assignments; overdue assignments (at the end of the interval).',
    ),
    source: t('M7, API d’agrégats de la formation', 'M7 training aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m7.training'],
    periodKind: 'at_date',
    exclusions: t(
      'Comptes désactivés ; assignations dispensées (`waived`).',
      'Deactivated accounts; waived assignments.',
    ),
    unit: 'ratio',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'protocols',
    section: 'e2a',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'completion_rate',
          expr: {
            op: 'ratio',
            num: { op: 'latest', fact: 'm7.training', where: { status: 'completed' } },
            den: { op: 'latest', fact: 'm7.training', where: { status: { ne: 'waived' } } },
          },
        },
        { key: 'overdue', expr: { op: 'latest', fact: 'm7.training', where: { overdue: true } } },
      ],
    },
    drilldown: { module: 'm7', path: '/quality/training' },
    fixture: fx({ completion_rate: [0.7, 0.9], overdue: [1, 1] }),
  },
  {
    code: 'KPI-M8-042',
    version: 1,
    title: t('Déviations et CAPA', 'Deviations and CAPA'),
    formula: t(
      'Déviations détectées et CAPA mises en œuvre dans l’intervalle.',
      'Deviations detected and CAPA implemented in the interval.',
    ),
    source: t('M7, API d’agrégats des déviations et CAPA', 'M7 deviations and CAPA aggregate APIs'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m7.deviations', 'm7.capa'],
    periodKind: 'month',
    exclusions: t(
      'Rattachement par PNF non disponible (M7 ne relie pas encore une déviation à une PNF).',
      'Per-SOP attribution not available (M7 does not yet link a deviation to an SOP).',
    ),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'protocols',
    section: 'e2a',
    expr: {
      op: 'multi',
      parts: [
        { key: 'deviations', expr: { op: 'sum', fact: 'm7.deviations' } },
        { key: 'capa_implemented', expr: { op: 'sum', fact: 'm7.capa' } },
      ],
    },
    drilldown: { module: 'm7', path: '/quality/deviations' },
    fixture: fx({ deviations: [2, 1], capa_implemented: [0, 1] }),
  },
  {
    code: 'KPI-M8-043',
    version: 1,
    title: t('Veille bibliographique', 'Literature monitoring'),
    formula: t(
      'Exécutions réalisées ÷ exécutions attendues (⌊jours de l’intervalle ÷ fréquence de la stratégie⌋, somme des stratégies) ; écart maximal entre deux exécutions (jours).',
      'Completed runs ÷ expected runs (⌊interval days ÷ strategy frequency⌋, summed over strategies); maximum gap between two runs (days).',
    ),
    source: t('M3, API d’agrégats des exécutions', 'M3 runs aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m3.runs'],
    periodKind: 'month',
    exclusions: t(
      'Stratégies suspendues avec justification (hors statut `approved` ou `active`) ; exécutions non terminées.',
      'Strategies suspended with justification (status other than `approved` or `active`); unfinished runs.',
    ),
    unit: 'ratio',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'protocols',
    section: 'e2b',
    expr: {
      op: 'runs_vs_expected',
      fact: 'm3.runs',
      where: { strategyStatus: { in: ['approved', 'active'] }, runStatus: 'completed' },
    },
    drilldown: { module: 'm3', path: '/literature/strategies' },
    fixture: fx({
      ratio: [1, 0.833333],
      executed: [6, 5],
      expected: [6, 6],
      max_gap_days: [14, 14],
    }),
  },
  {
    code: 'KPI-M8-044',
    version: 1,
    title: t('Articles triés et cas créés', 'Articles screened and cases created'),
    formula: t(
      'Articles triés (niveau 1) et cas transmis à M1 dans l’intervalle.',
      'Articles screened (level 1) and cases handed off to M1 in the interval.',
    ),
    source: t('M3, API d’agrégats du tri', 'M3 screening aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m3.screening'],
    periodKind: 'month',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: ['substanceId'],
    ownerRole: 'pv_head',
    dashboard: 'protocols',
    section: 'e2b',
    expr: {
      op: 'multi',
      parts: [
        { key: 'screened', expr: { op: 'sum', fact: 'm3.screening', where: { kind: 'screened' } } },
        {
          key: 'cases_created',
          expr: { op: 'sum', fact: 'm3.screening', where: { kind: 'case_created' } },
        },
      ],
    },
    fixture: fx({ screened: [40, 35], cases_created: [1, 0] }),
  },
  {
    code: 'KPI-M8-045',
    version: 1,
    title: t('Mesures des PGR', 'RMP measures'),
    formula: t(
      'Engagements des plans de gestion des risques complétés et en retard (à la fin de l’intervalle).',
      'Risk management plan commitments completed and overdue (at the end of the interval).',
    ),
    source: t('M2, API d’agrégats des engagements', 'M2 RMP commitments aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m2.rmp_commitments'],
    periodKind: 'at_date',
    exclusions: t('Engagements levés (`waived`).', 'Waived commitments.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'pv_head',
    dashboard: 'protocols',
    section: 'e2c',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'completed',
          expr: { op: 'latest', fact: 'm2.rmp_commitments', where: { status: 'completed' } },
        },
        {
          key: 'overdue',
          expr: { op: 'latest', fact: 'm2.rmp_commitments', where: { status: 'overdue' } },
        },
      ],
    },
    drilldown: { module: 'm2', path: '/safety/rmp' },
    fixture: fx({ completed: [1, 2], overdue: [1, 0] }),
  },
  {
    code: 'KPI-M8-046',
    version: 1,
    title: t('Validation', 'Validation'),
    formula: t(
      'Tests exécutés ; tests en échec ; REQ couverts ÷ REQ `confirmé` (dernière version publiée).',
      'Tests executed; failed tests; covered REQs ÷ `confirmed` REQs (latest release).',
    ),
    source: t('M7, API d’agrégats de la validation', 'M7 validation aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m7.validation'],
    periodKind: 'version',
    exclusions: t('REQ retirés ; tests non exécutés.', 'Withdrawn REQs; tests not run.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'protocols',
    section: 'e2d',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'tests_executed',
          expr: {
            op: 'latest',
            fact: 'm7.validation',
            where: { kind: 'test_execution', result: { in: ['pass', 'fail', 'blocked'] } },
          },
        },
        {
          key: 'tests_failed',
          expr: {
            op: 'latest',
            fact: 'm7.validation',
            where: { kind: 'test_execution', result: 'fail' },
          },
        },
        {
          key: 'req_coverage',
          expr: {
            op: 'ratio',
            num: {
              op: 'latest',
              fact: 'm7.validation',
              where: { kind: 'requirement', reqStatus: 'confirmed', covered: true },
            },
            den: {
              op: 'latest',
              fact: 'm7.validation',
              where: { kind: 'requirement', reqStatus: 'confirmed' },
            },
          },
        },
      ],
    },
    drilldown: { module: 'm7', path: '/quality/validation' },
    fixture: fx({ tests_executed: [120, 120], tests_failed: [2, 2], req_coverage: [0.96, 0.96] }),
  },
  {
    code: 'KPI-M8-050',
    version: 1,
    title: t('Respect des délais par règle', 'Deadline compliance by rule'),
    formula: t(
      'Échéances `met` à temps ÷ (`met` + `missed`) dont l’échéance tombe dans l’intervalle, par `RULE_CODE` ; règles internes affichées à part.',
      'Deadlines `met` on time ÷ (`met` + `missed`) falling due in the interval, by `RULE_CODE`; internal rules shown separately.',
    ),
    source: t('M0, API d’agrégats des échéances', 'M0 deadlines aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m0.deadlines'],
    periodKind: 'month',
    exclusions: t(
      'Échéances levées (`waived`) ou remplacées (`superseded`) ; échéances ouvertes.',
      'Waived or superseded deadlines; open deadlines.',
    ),
    unit: 'ratio',
    dimensions: ['ruleCode'],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'regulatory',
          expr: {
            op: 'breakdown',
            by: 'ruleCode',
            expr: {
              op: 'ratio',
              num: {
                op: 'sum',
                fact: 'm0.deadlines',
                where: { status: 'met', late: false, internal: false },
              },
              den: {
                op: 'sum',
                fact: 'm0.deadlines',
                where: { status: { in: ['met', 'missed'] }, internal: false },
              },
            },
          },
        },
        {
          key: 'internal',
          expr: {
            op: 'ratio',
            num: {
              op: 'sum',
              fact: 'm0.deadlines',
              where: { status: 'met', late: false, internal: true },
            },
            den: {
              op: 'sum',
              fact: 'm0.deadlines',
              where: { status: { in: ['met', 'missed'] }, internal: true },
            },
          },
        },
      ],
    },
    drilldown: { module: 'm0', path: '/deadlines' },
    fixture: fx({
      'regulatory:M1_HC_SERIOUS_DOMESTIC_ADR_15D': [0.5, 1],
      'regulatory:M4_RECALL_HC_INITIAL_24H': [null, 1],
      internal: [0.5, null],
    }),
  },
  {
    code: 'KPI-M8-051',
    version: 1,
    title: t('Délai médian jour 0 → réception officielle', 'Median day 0 → official receipt'),
    formula: t(
      'Médiane (`metAt` − jour 0) des échéances de transmission respectées dans l’intervalle (date de respect), en heures ; `metAt` = réception officielle (INT-03).',
      'Median (`metAt` − day 0) of transmission deadlines met in the interval (met date), in hours; `metAt` = official receipt (INT-03).',
    ),
    source: t('M0 (échéances) et M6 (accusés)', 'M0 (deadlines) and M6 (acknowledgements)'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m0.deadlines'],
    periodKind: 'month',
    exclusions: t(
      'Échéances ouvertes ; règles sans transmission.',
      'Open deadlines; non-transmission rules.',
    ),
    unit: 'hours',
    dimensions: ['ruleCode'],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'median',
      fact: 'm0.deadlines',
      measure: 'day0ToMetHours',
      on: 'metDay',
      where: { status: 'met', transmission: true },
    },
    fixture: fx({ value: [270, 250] }),
  },
  {
    code: 'KPI-M8-052',
    version: 1,
    title: t('Retards et manquements', 'Late and missed deadlines'),
    formula: t(
      'Échéances `missed` et échéances respectées en retard (`lateByMinutes` > 0) dont l’échéance tombe dans l’intervalle.',
      'Deadlines `missed` and deadlines met late (`lateByMinutes` > 0) falling due in the interval.',
    ),
    source: t('M0, API d’agrégats des échéances', 'M0 deadlines aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m0.deadlines'],
    periodKind: 'month',
    exclusions: t(
      'La cause saisie en texte libre dans la justification n’est pas reprise (risque de renseignement personnel) : consulter l’échéance dans M0.',
      'The free-text cause in the justification is not reproduced (personal information risk): see the deadline in M0.',
    ),
    unit: 'count',
    dimensions: ['ruleCode'],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'multi',
      parts: [
        { key: 'missed', expr: { op: 'sum', fact: 'm0.deadlines', where: { status: 'missed' } } },
        {
          key: 'met_late',
          expr: { op: 'sum', fact: 'm0.deadlines', where: { status: 'met', late: true } },
        },
      ],
    },
    drilldown: { module: 'm0', path: '/deadlines' },
    fixture: fx({ missed: [2, 0], met_late: [1, 0] }),
  },
  {
    code: 'KPI-M8-053',
    version: 1,
    title: t('Taux de rejet des accusés', 'Acknowledgement rejection rate'),
    formula: t(
      'Accusés négatifs ÷ accusés reçus dans l’intervalle (M6 et ACK E2B de M1).',
      'Negative acknowledgements ÷ acknowledgements received in the interval (M6 and M1 E2B ACKs).',
    ),
    source: t(
      'M6 (API d’agrégats des accusés) et événements `icsr.message.*` de M1',
      'M6 acks aggregate API and M1 `icsr.message.*` events',
    ),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m6.acks', 'ev.icsr.ack'],
    periodKind: 'month',
    exclusions: t(
      'Essais en bac à sable (environnement `test`).',
      'Sandbox tests (`test` environment).',
    ),
    unit: 'ratio',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'ratio',
      num: {
        op: 'sum',
        fact: ['m6.acks', 'ev.icsr.ack'],
        where: { negative: true, environment: 'production' },
      },
      den: { op: 'sum', fact: ['m6.acks', 'ev.icsr.ack'], where: { environment: 'production' } },
    },
    drilldown: { module: 'm6', path: '/submissions' },
    fixture: fx({ value: [0.166667, 0] }),
  },
  {
    code: 'KPI-M8-054',
    version: 1,
    title: t('Documents en attente de signature', 'Documents awaiting signature'),
    formula: t(
      'Étapes de signature ouvertes et leur âge médian (jours), à la fin de l’intervalle.',
      'Open signature steps and their median age (days), at the end of the interval.',
    ),
    source: t('M0, API d’agrégats des signatures', 'M0 signatures aggregate API'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m0.signatures'],
    periodKind: 'at_date',
    exclusions: t('Aucune.', 'None.'),
    unit: 'count',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'multi',
      parts: [
        {
          key: 'open',
          expr: { op: 'latest', fact: 'm0.signatures', where: { status: 'pending' } },
        },
        {
          key: 'median_age_days',
          expr: {
            op: 'latest',
            fact: 'm0.signatures',
            where: { status: 'pending' },
            value: { median: 'ageDays' },
          },
        },
      ],
    },
    drilldown: { module: 'm0', path: '/tasks' },
    fixture: fx({ open: [3, 1], median_age_days: [5, 4] }),
  },
  {
    code: 'KPI-M8-055',
    version: 1,
    title: t('Préparation à l’inspection BPV', 'GVP inspection readiness'),
    formula: t(
      'Indicateurs du tableau GUI-0063 de M7-23, repris sans recalcul (numérateur ÷ dénominateur fournis par M7).',
      'Indicators of the M7-23 GUI-0063 dashboard, taken without recalculation (numerator ÷ denominator supplied by M7).',
    ),
    source: t('M7, tableau GUI-0063', 'M7 GUI-0063 dashboard'),
    sourceKind: 'aggregate_api',
    sourceRefs: ['m7.gui0063'],
    periodKind: 'at_date',
    exclusions: t('Celles du tableau de M7.', 'Those of the M7 dashboard.'),
    unit: 'ratio',
    dimensions: [],
    ownerRole: 'qa',
    dashboard: 'compliance',
    section: 'e3',
    expr: {
      op: 'latest_ratio_by',
      fact: 'm7.gui0063',
      by: 'code',
      num: 'numerator',
      den: 'denominator',
    },
    drilldown: { module: 'm7', path: '/quality/gvp' },
    fixture: fx({ 'GVP-01': [null, 0.9], 'GVP-02': [null, 0.75] }),
  },
];

/** Définition du catalogue par code. */
export function findMetricDefinition(code: string): M8MetricDefinitionDef | undefined {
  return M8_METRIC_CATALOGUE.find((d) => d.code === code);
}

/** Codes du catalogue. */
export const M8_METRIC_CODES: readonly string[] = M8_METRIC_CATALOGUE.map((d) => d.code);
