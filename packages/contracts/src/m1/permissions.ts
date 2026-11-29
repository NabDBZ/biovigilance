/**
 * Permissions de M1 (`M1_cas_individuels.md` §4 ; matrice globale 04 §5.2) et indicateurs de
 * configuration de M1 (§6, gérés par M0 : INT-15).
 *
 * Les signatures (`reviewed`, `approved`, `submitted`) passent par `@biovigil/esign` : la
 * permission M1 autorise l'action, la signification est contrôlée par M0. La PII est masquée par
 * défaut pour tous ; le démasquage exige un motif et il est audité.
 *
 * Les comptes de service (M2, M3, M8) reçoivent leurs permissions techniques par attribution
 * (`m1.aggregate.read`, `m1.case.create_from_literature`, `m1.literature_case.search`,
 * `m1.meddra.read`) ; aucun rôle humain ne reçoit `m1.case.create_from_literature`.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M1 : rôles par défaut et, le cas échéant, rôles soumis à une condition ABAC. */
export interface M1PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
  /** Rôles de `defaultRoles` restreints par une politique (ex. « proposer » seulement). */
  conditionalRoles?: RoleCode[];
}

const PV: RoleCode[] = ['pv_head', 'pv_specialist', 'medical_reviewer'];

function perm<C extends `m1.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): M1PermissionDef & { code: C } {
  return {
    code,
    labelKey: `m1.permissions.${code.slice('m1.'.length)}`,
    defaultRoles,
    ...(conditionalRoles ? { conditionalRoles } : {}),
  };
}

/** Catalogue des permissions de M1 (§4). */
export const M1_PERMISSIONS = [
  // Réception
  perm('m1.intake.submit', [
    'employee',
    'pv_head',
    'pv_specialist',
    'medical_reviewer',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
  ]),
  perm('m1.intake.read', [...PV, 'qa', 'read_only_auditor']),
  perm('m1.intake.import', ['pv_head', 'pv_specialist']),
  perm('m1.intake.validate', PV),
  perm('m1.intake.exclude', ['medical_reviewer']),
  // Cas et versions
  perm('m1.case.read', [...PV, 'qa', 'regulatory_affairs', 'read_only_auditor']),
  perm('m1.case.edit', PV),
  perm('m1.case.code', PV),
  perm('m1.case.transition', PV),
  /** Proposer gravité, caractère prévu, causalité (pv_specialist) ; confirmer : `m1.assessment.confirm`. */
  perm('m1.assessment.propose', PV),
  perm('m1.assessment.confirm', ['pv_head', 'medical_reviewer']),
  perm('m1.case.review_sign', ['pv_head', 'medical_reviewer']),
  perm('m1.case.approve', ['pv_head']),
  perm('m1.nullification.propose', PV),
  perm('m1.case.nullify', ['pv_head']),
  /** Décision à deux personnes pour une fusion (pv_specialist avec medical_reviewer). */
  perm('m1.duplicate.decide', PV, ['pv_specialist']),
  perm('m1.controlled_case.read', [...PV, 'qp_rsd', 'qa', 'read_only_auditor']),
  /** Démasquage motivé ; `read_only_auditor` : en session d'inspection seulement. */
  perm('m1.pii.unmask', [...PV, 'read_only_auditor'], ['read_only_auditor']),
  perm('m1.followup.manage', ['pv_head', 'pv_specialist']),
  // Messages
  perm('m1.message.generate', ['pv_head', 'pv_specialist']),
  perm('m1.message.read', [...PV, 'qa', 'read_only_auditor']),
  perm('m1.message.submit', ['pv_head']),
  // RSI et MedDRA
  perm('m1.rsi.read', [...PV, 'qa', 'regulatory_affairs', 'read_only_auditor']),
  perm('m1.rsi.manage', ['pv_head', 'medical_reviewer', 'regulatory_affairs']),
  perm('m1.meddra.read', [...PV, 'qa', 'read_only_auditor']),
  perm('m1.meddra.load', ['admin_system']),
  perm('m1.meddra.activate', ['pv_head']),
  // Ententes, partenaires, configuration
  perm('m1.sdea_terms.read', [...PV, 'qa', 'regulatory_affairs', 'read_only_auditor']),
  perm('m1.sdea_terms.manage', ['pv_head']),
  perm('m1.partner_exchange.read', [...PV, 'qa', 'read_only_auditor']),
  perm('m1.partner_exchange.create', ['pv_head', 'pv_specialist']),
  perm('m1.reconciliation.run', ['pv_head', 'pv_specialist']),
  perm('m1.config.read', ['pv_head', 'qa', 'read_only_auditor']),
  // Restitution
  perm(
    'm1.dashboard.read',
    [...PV, 'qp_rsd', 'qa', 'regulatory_affairs', 'read_only_auditor'],
    ['qp_rsd'],
  ),
  perm('m1.export.generate', [...PV, 'qa', 'regulatory_affairs', 'read_only_auditor']),
  perm('m1.metrics.read', ['pv_head', 'pv_specialist']),
  perm('m1.audit.read', ['admin_system', 'pv_head', 'qa', 'read_only_auditor']),
  // Comptes de service (DC-M2-03, DC-M3-01, DC-M3-02)
  perm('m1.aggregate.read', ['pv_head']),
  perm('m1.case.create_from_literature', []),
  perm('m1.literature_case.search', PV),
] as const satisfies readonly M1PermissionDef[];

/** Code d'une permission de M1. */
export type M1PermissionCode = (typeof M1_PERMISSIONS)[number]['code'];

/** Codes des permissions de M1. */
export const M1_PERMISSION_CODES: readonly string[] = M1_PERMISSIONS.map((p) => p.code);

// ───────────────────────────── Indicateurs de configuration (§6) ─────────────────────────────

/**
 * Indicateur de configuration de M1 : {@link FeatureFlagDef} du socle (clé `m1.<nom>`, valeur
 * prudente obligatoire, approbation `pv_head`) + nom historique de la spec (§6).
 */
export interface M1FeatureFlagDef extends FeatureFlagDef {
  /** Nom historique de la spec (§6). */
  specName: string;
  prudentDefault: boolean | string | number;
  /** Motif de la valeur prudente. */
  rationale: string;
}

const flag = (
  specName: string,
  prudentDefault: boolean | string | number,
  rationale: string,
  openQuestion?: string,
): M1FeatureFlagDef => ({
  key: `m1.${specName.toLowerCase()}`,
  specName,
  prudentDefault,
  descriptionKey: `m1.flags.${specName.toLowerCase()}`,
  approverRole: 'pv_head',
  ...(openQuestion ? { openQuestion } : {}),
  rationale,
});

/**
 * Indicateurs de configuration de M1 (§6), déclarés au manifeste (`M1_MANIFEST.featureFlags`,
 * INT-15) ; les références `Q-NN` renvoient aux questions ouvertes de la spec M1.
 */
export const M1_FEATURE_FLAGS: readonly M1FeatureFlagDef[] = [
  flag('HC_CV_FORMAT', 'R2', 'REQ-M1-019 : R3 « en cours de mise en œuvre »', 'Q-01'),
  flag('HC_REGIONAL_PROFILE', 'hc-cv-r2@draft', 'spécifications régionales à obtenir', 'Q-01'),
  flag('TREAT_MEDICALLY_IMPORTANT_AS_SERIOUS', true, 'prudence', 'Q-03'),
  flag('UNKNOWN_COUNTRY_IS_DOMESTIC', true, 'prudence'),
  flag('FATAL_NOT_LISTED_IS_UNEXPECTED', true, 'décès non mentionné dans la monographie'),
  flag('LOE_RULE_ENABLED_FOR_ALL_BIOMED_DINS', true, 'prudence', 'Q-05'),
  flag('TRANSMIT_REPORTER_IDENTITY_TO_HC', false, 'Loi 25 ; nullFlavor MSK', 'Q-09'),
  flag('TRANSMIT_PATIENT_DOB_TO_HC', false, 'minimisation : âge transmis', 'Q-09'),
  flag('FLAG_LIT_ATTACH', false, "droits d'auteur des articles (C.4.r.2)", 'Q-02'),
  flag('CV_DB_IMPORT_ENABLED', true, 'REQ-M1-012 : conscience et doublons'),
  flag('CV_DB_CASES_AUTO_SUBMIT', false, 'prudence', 'Q-04'),
  flag('DUE_TIME_MODE', 'end_of_day_toronto', 'fin de journée HE', 'Q-07'),
  flag('INTERNAL_TARGET_ON_TIME_RATE', 0.95, 'cible interne Biomed (aucun seuil officiel)'),
  // Contrats 0.3.0 (demande `2026-11-29-m1-domaine` §2 ; lots M1-17, M1-21).
  flag(
    'PARTNER_AWARENESS_STARTS_CLOCK',
    true,
    'jour 0 dès la connaissance par le concédant ou le tiers mandaté (délai le plus court)',
    'QO-16',
  ),
  flag(
    'LICENSOR_FOREIGN_PRODUCT_IS_BIOMED',
    true,
    'cas étranger du produit du concédant traité comme produit Biomed (déclarable)',
    'QO-05',
  ),
];
