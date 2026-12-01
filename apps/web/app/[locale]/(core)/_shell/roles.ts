/**
 * Rôles RBAC et permissions de navigation — LISTE LOCALE PROVISOIRE (dette M0-10).
 *
 * En attendant `@biovigil/contracts` (jalon C0 : `authz/permissions.ts`, rôles de 04 §5.1) et
 * l'implémentation `@biovigil/identity` (M0-12/13), la coquille web utilise cette table pour
 * filtrer la navigation et les widgets. Elle reprend :
 *  - les 11 rôles de `04_registres_transverses.md` §5.1 ;
 *  - les permissions de lecture M0 de `M0_socle.md` §4.2 (◐ compté comme permis pour l'affichage) ;
 *  - une permission provisoire `<module>.nav.view` par module, dérivée de la matrice 04 §5.2
 *    (toute case autre que « — »), que chaque module remplacera par sa vraie permission.
 * À ALIGNER sur `@biovigil/contracts` après C0 (voir CHANGELOG). Le contrôle d'accès réel est
 * toujours fait par l'API ; ce filtrage n'est qu'un confort d'affichage.
 */

export const ROLES = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
  'employee',
  'privacy_officer',
  'executive_reader',
] as const;

export type Role = (typeof ROLES)[number];

const ALL: readonly Role[] = ROLES;
const BUSINESS_READERS: readonly Role[] = [
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
];

/** Permission → rôles qui la détiennent (provisoire). */
export const PERMISSION_ROLES: Readonly<Record<string, readonly Role[]>> = {
  'core.task.read': ALL,
  'core.deadline.read': [...BUSINESS_READERS, 'admin_system', 'executive_reader'],
  'core.document.read': [...BUSINESS_READERS, 'admin_system'],
  'core.search.use': [...BUSINESS_READERS, 'admin_system', 'executive_reader'],
  /** Recherche (E12) sans condition ABAC (calculée par la session). */
  'core.search.use:all': BUSINESS_READERS,
  'core.referential.read': [...BUSINESS_READERS, 'admin_system', 'executive_reader'],
  'core.audit.read': [...BUSINESS_READERS, 'admin_system', 'privacy_officer'],
  /** Piste d'audit complète (E14) : `core.audit.read` sans condition ABAC (calculée par la session). */
  'core.audit.read:all': ['pv_head', 'qa', 'read_only_auditor'],
  'core.audit.export': ['pv_head', 'qp_rsd', 'qa', 'read_only_auditor'],
  'core.audit.verify_chain': ['admin_system', 'qa', 'read_only_auditor'],
  'core.inspection.manage': ['pv_head', 'qp_rsd', 'qa'],
  'core.disposal.request': ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs'],
  'core.legal_hold.manage': ['pv_head', 'qp_rsd', 'qa'],
  'core.import.run': ['pv_head', 'pv_specialist', 'qp_rsd', 'qa', 'regulatory_affairs'],
  'core.import.review': ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs'],
  'core.template.manage': ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs'],
  'core.user.manage': ['admin_system'],
  'core.settings.propose': ['admin_system'],
  'core.settings.approve': ['pv_head', 'qp_rsd', 'qa'],
  'core.flags.propose': ['admin_system'],
  'core.flags.approve': ['pv_head', 'qa'],
  'core.system.info': ['admin_system', 'qa', 'read_only_auditor'],
  /** Indicateurs AQ de l'accueil (E2, M0-49) : permission d'affichage provisoire. */
  'core.qa.dashboard': ['qa', 'pv_head', 'qp_rsd'],
  // Permissions réelles des écrans principaux des modules (INT-FINAL) : rôles par défaut relevés
  // sur `GET /me` de l'API assemblée (manifestes M1 à M7). Documentation et tests seulement :
  // la session lit ces permissions dans l'API.
  'm1.case.read': [
    'pv_head',
    'pv_specialist',
    'qa',
    'regulatory_affairs',
    'medical_reviewer',
    'read_only_auditor',
  ],
  'm2.dashboard.read': [...BUSINESS_READERS, 'admin_system'],
  // Tableau de bord de M3 : `m3.kpi.read` et `m3.source.read` (la plus restreinte).
  'm3.source.read': [
    'admin_system',
    'pv_head',
    'pv_specialist',
    'medical_reviewer',
    'qa',
    'read_only_auditor',
  ],
  'm4.dashboard.read': BUSINESS_READERS,
  'm5.dashboard.read': [...BUSINESS_READERS, 'admin_system', 'executive_reader'],
  'm7.validation.read': [...BUSINESS_READERS, 'admin_system', 'privacy_officer'],
  'm6.dashboard.read': [
    'admin_system',
    'pv_head',
    'pv_specialist',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'medical_reviewer',
    'read_only_auditor',
  ],
  'm8.dashboard.read': [
    'pv_head',
    'pv_specialist',
    'medical_reviewer',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'executive_reader',
    'read_only_auditor',
    'privacy_officer',
  ],
};

/**
 * Permissions d'affichage seulement (aucune route de l'API ne les exige) : seules permissions de
 * la table ajoutées à celles de `GET /me` (INT-FINAL). Les autres viennent de l'API.
 */
export const DISPLAY_ONLY_PERMISSIONS: ReadonlySet<string> = new Set([
  // File de travail : route `session` (toute session), sans permission dans l'API.
  'core.task.read',
  'core.qa.dashboard',
]);

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** Ensemble des permissions accordées par une liste de rôles. */
export function permissionsForRoles(roles: readonly Role[]): ReadonlySet<string> {
  const granted = new Set<string>();
  for (const [permission, holders] of Object.entries(PERMISSION_ROLES)) {
    if (holders.some((role) => roles.includes(role))) granted.add(permission);
  }
  return granted;
}
