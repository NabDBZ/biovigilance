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
/** Rôles ayant une lecture des dossiers réglementés (tous sauf `employee` et `privacy_officer`). */
const REGULATED_READERS: readonly Role[] = ROLES.filter(
  (r) => r !== 'employee' && r !== 'privacy_officer',
);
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
  'core.referential.read': [...BUSINESS_READERS, 'admin_system', 'executive_reader'],
  'core.audit.read': [...BUSINESS_READERS, 'admin_system', 'privacy_officer'],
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
  'm1.nav.view': REGULATED_READERS,
  'm2.nav.view': REGULATED_READERS,
  'm3.nav.view': REGULATED_READERS,
  'm4.nav.view': REGULATED_READERS,
  'm5.nav.view': REGULATED_READERS,
  'm6.nav.view': [...REGULATED_READERS, 'privacy_officer'],
  'm7.nav.view': ALL,
  'm8.nav.view': [...BUSINESS_READERS, 'executive_reader'],
};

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
