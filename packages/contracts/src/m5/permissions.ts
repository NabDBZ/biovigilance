/**
 * Permissions de M5 (`M5_veille_homologations.md` §4 ; matrice globale 04 §5.2), nommées
 * `m5.<objet>.<action>`, et indicateurs de configuration de M5 (gérés par M0, INT-15).
 *
 * CR-M5-03 (A) : `executive_reader` lit le tableau de bord, le pipeline (sans conditions
 * financières) et les rapports approuvés ; aucune écriture, signature, démasquage ni accès à
 * l'audit. `admin_system` configure les sources sans aucune saisie métier.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M5 : rôles par défaut et rôles soumis à une condition ABAC. */
export interface M5PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
  conditionalRoles?: RoleCode[];
}

function perm<C extends `m5.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): M5PermissionDef & { code: C } {
  return {
    code,
    labelKey: `m5.permissions.${code.slice('m5.'.length)}`,
    defaultRoles,
    ...(conditionalRoles ? { conditionalRoles } : {}),
  };
}

/** Les 8 rôles de la ligne « Lire le tableau de bord » du §4. */
const READ_ALL: RoleCode[] = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
];
const RA: RoleCode = 'regulatory_affairs';

/** Catalogue des permissions de M5 (§4). */
export const M5_PERMISSIONS = [
  // Lecture
  perm('m5.dashboard.read', [...READ_ALL, 'executive_reader']),
  perm('m5.authorization.read', [...READ_ALL, 'executive_reader']),
  perm('m5.watch.read', READ_ALL),
  // Homologations
  /** `qp_rsd` : permis RSD seulement. */
  perm('m5.authorization.write', [RA, 'qp_rsd'], ['qp_rsd']),
  perm('m5.authorization.transition', [RA, 'qp_rsd'], ['qp_rsd']),
  perm('m5.authorization.waive_approve', ['qa']),
  perm('m5.baseline.freeze', [RA]),
  perm('m5.milestone.write', [RA]),
  perm('m5.question.manage', [RA]),
  // Concédants
  perm('m5.deal.read', ['pv_head', 'qp_rsd', 'qa', RA, 'read_only_auditor', 'executive_reader']),
  perm('m5.deal.write', [RA]),
  /** `read_only_auditor` : lecture pour l'audit seulement. */
  perm('m5.deal.financials', [RA, 'read_only_auditor'], ['read_only_auditor']),
  // Référentiels
  perm('m5.reference.propose', [RA]),
  /** 2e personne, différente de l'auteur (REQ-M5-028). */
  perm('m5.reference.verify', ['qp_rsd', 'qa', RA], [RA]),
  // Veille
  perm('m5.watchlist.manage', ['pv_head', 'qp_rsd', RA]),
  /** `pv_head`, `pv_specialist` : alertes de rappel et PV ; `qp_rsd` : RSD. */
  perm(
    'm5.alert.triage',
    ['pv_head', 'pv_specialist', 'qp_rsd', 'qa', RA],
    ['pv_head', 'pv_specialist', 'qp_rsd'],
  ),
  perm('m5.regchange.assess', ['pv_head', 'qp_rsd', 'qa', RA]),
  perm('m5.regchange.review_critical', ['qa']),
  perm('m5.search.record', ['pv_head', 'pv_specialist', 'qp_rsd', 'qa', RA, 'medical_reviewer']),
  // Sources et connecteurs
  perm('m5.source.manage', ['admin_system']),
  /** `regulatory_affairs` : relance seulement. */
  perm('m5.source.run', ['admin_system', RA], [RA]),
  perm('m5.source.upload', [RA]),
  perm('m5.legacy_import.run', [RA, 'qa']),
  // VAN, indicateurs, rapport
  perm('m5.npv.recalculate', [RA]),
  perm('m5.npv.read', [RA, 'qp_rsd', 'qa', 'read_only_auditor']),
  perm('m5.report.read', [...READ_ALL, 'executive_reader'], ['executive_reader']),
  perm('m5.report.author', [RA]),
  perm('m5.report.review', ['qa']),
  /** Approbateur à confirmer (QO 12) : `qp_rsd` par défaut. */
  perm('m5.report.approve', ['qp_rsd']),
  perm('m5.export.generate', [RA, 'qa', 'read_only_auditor']),
  perm('m5.audit.read', ['qa', 'read_only_auditor']),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  perm('m5.aggregate.read', []),
] as const satisfies readonly M5PermissionDef[];

/** Code d'une permission de M5. */
export type M5PermissionCode = (typeof M5_PERMISSIONS)[number]['code'];

/** Codes des permissions de M5. */
export const M5_PERMISSION_CODES: readonly string[] = M5_PERMISSIONS.map((p) => p.code);

/** Indicateur de M5 : {@link FeatureFlagDef} + nom de la spec (`M5_…`). */
export interface M5FeatureFlagDef extends FeatureFlagDef {
  specName: string;
  rationale: string;
}

const flag = (
  specName: string,
  prudentDefault: FeatureFlagDef['prudentDefault'],
  rationale: string,
  approverRole: RoleCode = RA,
  openQuestion?: string,
): M5FeatureFlagDef => {
  const name = specName.slice('M5_'.length).toLowerCase();
  return {
    key: `m5.${name}`,
    specName,
    prudentDefault,
    descriptionKey: `m5.flags.${name}`,
    approverRole,
    ...(openQuestion ? { openQuestion } : {}),
    rationale,
  };
};

/**
 * Indicateurs de M5 (INT-15) ; `Q-NN` renvoie au §15 de la spec M5. `M5_DEL_BUSINESS_DAYS`
 * (§6) n'est pas déclaré : il est remplacé par le flag de règle du socle
 * `deadlines.business_days.M5_DEL_DEFICIENCY_RESPONSE` (registre 04 §2, DC-M2-02).
 */
export const M5_FEATURE_FLAGS: readonly M5FeatureFlagDef[] = [
  flag(
    'M5_ZERO_QTY_DECLARATION',
    true,
    'déclaration d’importation même sans quantité importée (prudent)',
    'qp_rsd',
  ),
  flag(
    'M5_FORECAST_USE_BENCHMARK',
    true,
    'prévisions sur les délais réels de Biomed (normes non tenues en 2025)',
  ),
  flag(
    'M5_LLM_SUMMARY',
    false,
    'résumé automatique désactivé (résidence des données, validation M7)',
    'qa',
    'Q-15',
  ),
  flag(
    'M5_NPV_R2_VARIANT',
    false,
    'variante R2 de la VAN désactivée (direction financière)',
    RA,
    'Q-13',
  ),
  flag('M5_REPORT_QA_REVIEW', true, 'revue `reviewed` par qa du rapport mensuel', 'qa'),
];
