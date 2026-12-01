/**
 * Permissions de M8 (`M8_statistiques.md` §4) et indicateurs de configuration (INT-15).
 *
 * `executive_reader` lit les tableaux (petits nombres masqués, `m8.small_cell.apply_to_executive`)
 * et les rapports mensuels approuvés ; il n'a ni passage au détail, ni export, ni signature.
 * Le compte de service de M8 (`svc_m8_stats`) reçoit par attribution les permissions techniques
 * d'agrégats des modules sources (`core.aggregate.read`, `m1.aggregate.read` …
 * `m7.aggregate.read`) et `m8.job.run` ; aucune permission d'écriture sur un autre module.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M8 : rôles par défaut. */
export interface M8PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
}

function perm<C extends `m8.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
): M8PermissionDef & { code: C } {
  return { code, labelKey: `m8.permissions.${code.slice('m8.'.length)}`, defaultRoles };
}

/** Lecteurs des tableaux (§4). */
export const M8_READERS: RoleCode[] = [
  'pv_head',
  'pv_specialist',
  'medical_reviewer',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'executive_reader',
  'read_only_auditor',
  'privacy_officer',
];

/** Catalogue des permissions de M8. */
export const M8_PERMISSIONS = [
  perm('m8.dashboard.read', M8_READERS),
  /** Passage au détail : jamais `executive_reader` ni `privacy_officer` (§4). */
  perm('m8.drilldown.read', [
    'pv_head',
    'pv_specialist',
    'medical_reviewer',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'read_only_auditor',
  ]),
  perm('m8.export.internal', [
    'pv_head',
    'pv_specialist',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'read_only_auditor',
  ]),
  perm('m8.export.external', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('m8.snapshot.manage', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('m8.snapshot.sign', ['pv_head', 'qp_rsd', 'qa']),
  perm('m8.snapshot.supersede', ['qa']),
  perm('m8.exec_report.read', [
    'pv_head',
    'qp_rsd',
    'qa',
    'regulatory_affairs',
    'executive_reader',
    'read_only_auditor',
  ]),
  perm('m8.exec_report.sign', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('m8.exec_report.distribute', ['regulatory_affairs', 'qa']),
  perm('m8.definition.read', M8_READERS),
  perm('m8.definition.author', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('m8.definition.approve', ['qa']),
  /** Commandes du travailleur (rapport mensuel, lectures planifiées) : compte de service seulement. */
  perm('m8.job.run', []),
] as const satisfies readonly M8PermissionDef[];

/** Code d'une permission de M8. */
export type M8PermissionCode = (typeof M8_PERMISSIONS)[number]['code'];

/** Permissions techniques d'agrégats attribuées au compte de service de M8. */
export const M8_SERVICE_PERMISSIONS = [
  'core.aggregate.read',
  'm1.aggregate.read',
  'm2.aggregate.read',
  'm3.aggregate.read',
  'm4.aggregate.read',
  'm5.aggregate.read',
  'm6.aggregate.read',
  'm7.aggregate.read',
  /** Tableau GUI-0063 repris sans recalcul par `/m7/aggregate/gui0063` (M7-23). */
  'm7.gvp_dashboard.read',
  'm8.job.run',
  /** Documents du rapport mensuel (création, lecture, soumission à la revue) et échéances. */
  'core.document.create',
  'core.document.read',
  'core.document.edit',
  'core.deadline.read',
] as const;

/** Rôle du compte de service de M8. */
export const M8_SERVICE_ROLE = 'svc_m8_stats';

/** Seuil de petits nombres proposé (QO-M8-01, valeur prudente). */
export const M8_SMALL_CELL_THRESHOLD_DEFAULT = 5;

/** Indicateurs de M8 (INT-15). */
export const M8_FEATURE_FLAGS: readonly FeatureFlagDef[] = [
  {
    key: 'm8.small_cell.threshold',
    prudentDefault: M8_SMALL_CELL_THRESHOLD_DEFAULT,
    descriptionKey: 'm8.flags.small_cell_threshold',
    approverRole: 'privacy_officer',
    openQuestion: 'QO-M8-01',
    rationale:
      'Seuil de 5 proposé par Biomed ; valeur à confirmer par la responsable Loi 25 et la QA.',
  },
  {
    key: 'm8.small_cell.apply_to_executive',
    prudentDefault: true,
    descriptionKey: 'm8.flags.small_cell_apply_to_executive',
    approverRole: 'privacy_officer',
    openQuestion: 'QO-M8-01',
    rationale: 'Masquage appliqué aussi à la direction (prudent).',
  },
  {
    key: 'm8.small_cell.apply_to_internal',
    prudentDefault: false,
    descriptionKey: 'm8.flags.small_cell_apply_to_internal',
    approverRole: 'privacy_officer',
    openQuestion: 'QO-M8-01',
    rationale: 'Exports internes non masqués : utilisateurs autorisés du module source.',
  },
  {
    key: 'm8.post_market_studies.enabled',
    prudentDefault: false,
    descriptionKey: 'm8.flags.post_market_studies',
    approverRole: 'pv_head',
    openQuestion: 'QO-M8-02',
    rationale: 'Aucun module n’enregistre les études : section « non disponible ».',
  },
  {
    key: 'm8.exec_report.consolidate_m5',
    prudentDefault: false,
    descriptionKey: 'm8.flags.exec_report_consolidate_m5',
    approverRole: 'regulatory_affairs',
    openQuestion: 'QO-M8-03',
    rationale: 'Deux rapports distincts ; M8 renvoie au rapport de M5 sans le dupliquer.',
  },
];
