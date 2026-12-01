/**
 * Permissions de M7 (`M7_qualite_validation.md` §4 ; matrice globale 04 §5.2) et indicateurs de
 * configuration de M7 (gérés par M0, INT-15).
 *
 * `privacy_officer` (DC-M7-01) : tant qu'aucune personne n'est désignée, rôle assumé par `qa`
 * avec délégation écrite (flag `m7.privacy_officer.fallback_qa`). `employee` (INT-13) : créer un
 * changement, ouvrir une déviation, signaler un incident Loi 25, attester sa formation (matrice
 * 04 §5.2). Les comptes de service (CI, pipeline) reçoivent `m7.ci.sync` et `m7.release.gate`
 * par attribution : aucun rôle humain. Le démasquage pour un inspecteur passe par M0
 * (`POST /api/v1/m0/pii/unmask`, INT-08) : aucune permission M7.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M7 : rôles par défaut et rôles soumis à une condition ABAC. */
export interface M7PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
  conditionalRoles?: RoleCode[];
}

function perm<C extends `m7.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): M7PermissionDef & { code: C } {
  return {
    code,
    labelKey: `m7.permissions.${code.slice('m7.'.length)}`,
    defaultRoles,
    ...(conditionalRoles ? { conditionalRoles } : {}),
  };
}

/** Rôles internes de la matrice du §4 (hors `read_only_auditor`). */
const INTERNAL: RoleCode[] = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'privacy_officer',
];

/** Catalogue des permissions de M7 (§4, §7). */
export const M7_PERMISSIONS = [
  // Validation
  perm('m7.validation.read', [...INTERNAL, 'read_only_auditor']),
  perm('m7.validation.author', ['admin_system', 'pv_head', 'qa', 'regulatory_affairs']),
  /** `admin_system` : OQ seulement ; les autres : PQ. */
  perm(
    'm7.test.execute',
    [
      'admin_system',
      'pv_head',
      'pv_specialist',
      'qp_rsd',
      'regulatory_affairs',
      'medical_reviewer',
    ],
    ['admin_system'],
  ),
  perm('m7.vsr.review', ['pv_head']),
  perm('m7.vsr.approve', ['qa']),
  perm('m7.system.manage', ['qa', 'admin_system']),
  perm('m7.risk_assessment.manage', ['qa', 'admin_system', 'pv_head']),
  perm('m7.connector.qualify', ['qa']),
  /** Compte de service CI (synchronisation des exigences, tests, versions) : aucun rôle humain. */
  perm('m7.ci.sync', []),
  /** Pipeline de déploiement (`GET /releases/{id}/gate`) : aucun rôle humain. */
  perm('m7.release.gate', []),
  // Changements
  perm('m7.change.create', ['employee', ...INTERNAL]),
  perm('m7.change.assess', ['admin_system', 'qa']),
  /** `pv_head` si la PV est touchée ; `qp_rsd` si le RSD ; `privacy_officer` si les RP. */
  perm(
    'm7.change.approve',
    ['pv_head', 'qp_rsd', 'qa', 'privacy_officer'],
    ['pv_head', 'qp_rsd', 'privacy_officer'],
  ),
  perm('m7.change.implement', ['admin_system']),
  perm('m7.change.emergency', ['admin_system', 'pv_head']),
  // Déviations et CAPA
  perm('m7.deviation.open', ['employee', ...INTERNAL]),
  perm('m7.deviation.investigate', ['qa', 'pv_head']),
  perm('m7.capa.manage', ['qa', 'pv_head']),
  perm('m7.quality.close', ['qa']),
  // PNF et formation
  /** Par famille : PV (`pv_head`), RSD (`qp_rsd`), RA, RP (`privacy_officer`). */
  perm(
    'm7.sop.manage',
    ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs', 'privacy_officer'],
    ['pv_head', 'qp_rsd', 'regulatory_affairs', 'privacy_officer'],
  ),
  perm('m7.training.attest', ['employee', ...INTERNAL]),
  perm('m7.training_matrix.manage', ['pv_head', 'qp_rsd', 'qa']),
  // Qualifications, fournisseurs, audits, revues
  perm('m7.supplier.manage', ['qa', 'pv_head']),
  perm('m7.audit.manage', ['qa', 'pv_head']),
  perm('m7.review.manage', ['qa', 'admin_system']),
  // Inspections (sessions tenues par M0, INT-08)
  perm('m7.inspection.manage', ['pv_head', 'qa', 'qp_rsd']),
  /** `qp_rsd` : inspections du BSC seulement. */
  perm('m7.inspector_session.open', ['pv_head', 'qp_rsd', 'qa'], ['qp_rsd']),
  perm('m7.gvp_dashboard.read', [...INTERNAL, 'read_only_auditor']),
  // Confidentialité (Loi 25)
  /** `admin_system` : EFVP des systèmes (TI). */
  perm('m7.efvp.manage', ['admin_system', 'qa', 'privacy_officer'], ['admin_system']),
  perm('m7.privacy_incident.report', ['employee', ...INTERNAL]),
  perm('m7.privacy_incident.read', ['pv_head', 'qa', 'privacy_officer']),
  perm('m7.privacy_incident.manage', ['qa', 'privacy_officer']),
  perm('m7.privacy_register.export', ['privacy_officer']),
  // Continuité
  perm('m7.continuity.manage', ['admin_system', 'pv_head', 'qp_rsd', 'qa']),
  perm('m7.offline_kit.read', ['pv_head', 'qp_rsd', 'qa']),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  perm('m7.aggregate.read', []),
] as const satisfies readonly M7PermissionDef[];

/** Code d'une permission de M7. */
export type M7PermissionCode = (typeof M7_PERMISSIONS)[number]['code'];

/** Codes des permissions de M7. */
export const M7_PERMISSION_CODES: readonly string[] = M7_PERMISSIONS.map((p) => p.code);

/** Indicateur de M7 : {@link FeatureFlagDef} + motif. */
export interface M7FeatureFlagDef extends FeatureFlagDef {
  rationale: string;
}

/** Indicateurs de M7 (INT-15) ; `Q-NN` renvoie au §15 de la spec M7. */
export const M7_FEATURE_FLAGS: readonly M7FeatureFlagDef[] = [
  {
    key: 'm7.training.block_function',
    prudentDefault: true,
    descriptionKey: 'm7.flags.training_block_function',
    approverRole: 'qa',
    openQuestion: 'Q-04',
    rationale: 'formation non faite avant la date d’effet : blocage plutôt qu’avertissement',
  },
  {
    key: 'm7.privacy_officer.fallback_qa',
    prudentDefault: true,
    descriptionKey: 'm7.flags.privacy_officer_fallback_qa',
    approverRole: 'qa',
    openQuestion: 'Q-01',
    rationale:
      'rôle privacy_officer assumé par qa (délégation écrite) tant que personne n’est désigné',
  },
  {
    key: 'm7.continuity.propose_on_outage',
    prudentDefault: true,
    descriptionKey: 'm7.flags.continuity_propose_on_outage',
    approverRole: 'qa',
    rationale: 'une panne déclarée par M6 propose l’activation du plan de continuité',
  },
];
