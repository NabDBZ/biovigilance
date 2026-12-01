/**
 * Permissions de M6 (transcription de la matrice `M6_soumissions.md` §4).
 *
 * Comptes de service : `m6.submission.request` et `m6.submission.read` sont attribuées
 * nominativement aux comptes de service de M1, M2, M4, M5 et M7 (M0 §4 : permissions techniques
 * seulement, jamais de signature). Règles ABAC à enregistrer par M6 (lots M6-11, M6-12) :
 * signature d'un envoi au BSC (`HC_OCS`) réservée à `qp_rsd` ; signature PV (`HC_CV`, `HC_MHPD`)
 * à `pv_head` ; envoi au portail CSPS par le « représentant officiel » (REQ-M6-029).
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';

/** Codes des permissions de M6. */
export const M6_PERMISSION_CODES = [
  'm6.profile.read',
  'm6.profile.manage',
  'm6.dossier.manage',
  'm6.submission.request',
  'm6.submission.read',
  'm6.package.prepare',
  'm6.finding.accept',
  'm6.package.sign',
  'm6.package.download',
  'm6.transmission.read',
  'm6.transmission.send',
  'm6.transmission.cancel',
  'm6.transmission.fallback',
  'm6.journal.export',
  'm6.acknowledgement.manage',
  'm6.channel.read',
  'm6.channel.configure',
  'm6.channel.approve_direct',
  'm6.certificate.manage',
  'm6.enrollment.manage',
  'm6.outage.manage',
  'm6.reconciliation.review',
  'm6.dashboard.read',
  'm6.aggregate.read',
] as const;
/** Code d'une permission de M6. */
export type M6PermissionCode = (typeof M6_PERMISSION_CODES)[number];

/** Les 8 rôles de base de la matrice §4 (lecture). */
const ALL_READERS: RoleCode[] = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
];
const SENDERS: RoleCode[] = ['pv_head', 'pv_specialist', 'qp_rsd', 'regulatory_affairs'];
const SIGNERS: RoleCode[] = ['pv_head', 'qp_rsd', 'regulatory_affairs'];

function perm(code: M6PermissionCode, defaultRoles: RoleCode[]): PermissionDef {
  return { code, labelKey: `permissions.${code}`, defaultRoles: [...defaultRoles] };
}

/** Permissions déclarées dans le manifeste de M6. */
export const M6_PERMISSIONS: readonly PermissionDef[] = [
  perm('m6.profile.read', ALL_READERS),
  perm('m6.profile.manage', ['pv_head', 'regulatory_affairs']),
  perm('m6.dossier.manage', ['pv_head', 'regulatory_affairs']),
  perm('m6.submission.request', ['regulatory_affairs']),
  perm('m6.submission.read', ALL_READERS),
  perm('m6.package.prepare', SENDERS),
  perm('m6.finding.accept', SIGNERS),
  perm('m6.package.sign', SIGNERS),
  perm('m6.package.download', SENDERS),
  perm('m6.transmission.read', ALL_READERS),
  perm('m6.transmission.send', SENDERS),
  perm('m6.transmission.cancel', SIGNERS),
  perm('m6.transmission.fallback', SIGNERS),
  perm('m6.journal.export', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs', 'read_only_auditor']),
  perm('m6.acknowledgement.manage', ['regulatory_affairs']),
  perm('m6.channel.read', [
    'admin_system',
    'pv_head',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'read_only_auditor',
  ]),
  perm('m6.channel.configure', ['admin_system', 'regulatory_affairs']),
  perm('m6.channel.approve_direct', ['qa']),
  perm('m6.certificate.manage', ['admin_system']),
  perm('m6.enrollment.manage', ['admin_system', 'regulatory_affairs']),
  perm('m6.outage.manage', ['admin_system', 'pv_head', 'qp_rsd', 'regulatory_affairs']),
  perm('m6.reconciliation.review', ['pv_head', 'qa', 'regulatory_affairs']),
  perm('m6.dashboard.read', ALL_READERS),
  perm('m6.aggregate.read', []),
];

/**
 * Modules dont le compte de service reçoit `m6.submission.request` et `m6.submission.read`
 * (INT-02 ; M0 lot M0-15).
 */
export const M6_SUBMISSION_SERVICE_ACCOUNT_MODULES = ['m1', 'm2', 'm4', 'm5', 'm7'] as const;
