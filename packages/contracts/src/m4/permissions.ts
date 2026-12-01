/**
 * Permissions de M4 (`m4.<ressource>.<action>`), transcrites de la matrice
 * `M4_rappels_penuries_rsd.md` §4 (qui fait foi, 04 §5.2). Les restrictions plus fines (type
 * de fichier accepté selon le rôle, domaine d'un paramètre, désignation RSD active `qp`/`aqp`,
 * séparation des tâches, témoins distincts) sont des politiques ABAC ou des contrôles du domaine,
 * ajoutés par les lots d'implémentation.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';

/** Rôles qui lisent les plaintes, les ERS et les rappels (« L » de la matrice). */
const QUALITY_READERS: RoleCode[] = [
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
];
/** Rôles qui lisent les pénuries et cessations. */
const SUPPLY_READERS: RoleCode[] = [
  'pv_head',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'read_only_auditor',
];
/** Rôles qui lisent les incidents et rapports RSD. */
const RSD_READERS: RoleCode[] = ['qp_rsd', 'qa', 'regulatory_affairs', 'read_only_auditor'];
/** Rôles qui lisent les destructions, retours et commandes écrites. */
const RSD_STOCK_READERS: RoleCode[] = ['qp_rsd', 'qa', 'read_only_auditor'];

const p = (code: string, defaultRoles: RoleCode[]): PermissionDef => ({
  code,
  labelKey: `permissions.${code}`,
  defaultRoles,
});

/** Permissions déclarées par M4. */
export const M4_PERMISSIONS: readonly PermissionDef[] = [
  // Imports
  p('m4.import.read', ['qp_rsd', 'qa', 'regulatory_affairs', 'read_only_auditor']),
  p('m4.import.upload', ['qp_rsd', 'qa', 'regulatory_affairs']),
  /** ABAC : `qp_rsd` = stocks RSD ; `regulatory_affairs` = ventes, prévisions ; `qa` = tous. */
  p('m4.import.accept', ['qp_rsd', 'qa', 'regulatory_affairs']),
  // Plaintes
  p('m4.complaint.read', QUALITY_READERS),
  p('m4.complaint.create', ['pv_head', 'pv_specialist', 'qp_rsd', 'qa']),
  p('m4.complaint.triage', ['pv_head', 'pv_specialist', 'qa']),
  p('m4.complaint.notify_licensor', ['qa']),
  p('m4.complaint.close', ['qa']),
  p('m4.complaint.unmask_pii', ['pv_head', 'pv_specialist', 'qa', 'medical_reviewer']),
  // ERS
  p('m4.hha.read', QUALITY_READERS),
  p('m4.hha.edit', ['qa', 'medical_reviewer']),
  p('m4.hha.review', ['pv_head', 'medical_reviewer']),
  p('m4.hha.decide', ['qa']),
  // Rappels
  p('m4.recall.read', QUALITY_READERS),
  p('m4.recall.communicate', ['qa', 'regulatory_affairs']),
  p('m4.recall.manage', ['qa']),
  p('m4.recall.waive_non_responders', ['pv_head', 'qa']),
  p('m4.recall_consignee.manage', ['qa', 'regulatory_affairs']),
  // Pénuries, cessations, absence de vente, demandes des autorités
  p('m4.shortage.read', SUPPLY_READERS),
  p('m4.shortage.manage', ['regulatory_affairs']),
  p('m4.shortage.dismiss', ['qa', 'regulatory_affairs']),
  p('m4.shortage.post', ['regulatory_affairs']),
  p('m4.discontinuation.manage', ['regulatory_affairs']),
  p('m4.authority_request.respond', ['regulatory_affairs']),
  // Substances désignées
  p('m4.rsd_incident.read', RSD_READERS),
  p('m4.rsd_incident.create', ['qp_rsd', 'qa']),
  p('m4.rsd_incident.report', ['qp_rsd']),
  p('m4.rsd_threshold.author', ['qp_rsd']),
  p('m4.rsd_threshold.approve', ['qa']),
  p('m4.rsd_count.sign', ['qp_rsd', 'qa']),
  p('m4.rsd_monthly_report.read', RSD_READERS),
  p('m4.rsd_monthly_report.generate', ['qp_rsd']),
  p('m4.rsd_monthly_report.submit', ['qp_rsd']),
  p('m4.rsd_register.export', ['qp_rsd', 'qa', 'read_only_auditor']),
  p('m4.destruction.read', RSD_STOCK_READERS),
  p('m4.destruction.request', ['qp_rsd']),
  p('m4.destruction.witness', ['qp_rsd', 'qa']),
  // Retours et commandes écrites
  p('m4.return.read', RSD_STOCK_READERS),
  p('m4.return.authorize', ['qp_rsd', 'qa']),
  p('m4.return.qa_decide', ['qa']),
  p('m4.written_order.sign', ['qp_rsd']),
  // Paramètres et tableau de bord
  p('m4.settings.read', [
    'admin_system',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'read_only_auditor',
  ]),
  /** ABAC : domaine du paramètre (technique, RSD, qualité, pénuries). */
  p('m4.settings.manage', ['admin_system', 'qp_rsd', 'qa', 'regulatory_affairs']),
  p('m4.dashboard.read', QUALITY_READERS),
  /** Appels du travailleur (file `m4-jobs`) : comptes de service seulement, aucun rôle humain. */
  p('m4.job.run', []),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  p('m4.aggregate.read', []),
];

/** Codes des permissions de M4. */
export const M4_PERMISSION_CODES = M4_PERMISSIONS.map((perm) => perm.code);
