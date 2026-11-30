/**
 * Permissions de M2 (`M2_rapports_signaux.md` §4 ; matrice globale 04 §5.2) et indicateurs de
 * configuration de M2 (gérés par M0, INT-15).
 *
 * Légende du §4 : C (créer, modifier), V (voir), S (signer, approuver), T (transmettre). PSQ =
 * `medical_reviewer` ou `pv_head` (désignation `RegulatoryRole = qhp`, DC-M2-04 ; repli
 * `m2.qhp_roles`). `admin_system` n'a aucun accès en écriture aux données réglementées (seul le
 * paramétrage technique des autorités étrangères lui est ouvert, sous condition).
 * `read_only_auditor` voit tout (M2 ne stocke aucune PII).
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M2 : rôles par défaut et rôles soumis à une condition ABAC. */
export interface M2PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
  /** Rôles de `defaultRoles` restreints par une politique (ex. substances désignées). */
  conditionalRoles?: RoleCode[];
}

function perm<C extends `m2.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): M2PermissionDef & { code: C } {
  return {
    code,
    labelKey: `m2.permissions.${code.slice('m2.'.length)}`,
    defaultRoles,
    ...(conditionalRoles ? { conditionalRoles } : {}),
  };
}

/** Rôles « V » de presque toutes les lignes du §4 (sans `qp_rsd`). */
const READ: RoleCode[] = [
  'pv_head',
  'pv_specialist',
  'medical_reviewer',
  'regulatory_affairs',
  'qa',
  'read_only_auditor',
];
/** Lecture ouverte au `qp_rsd` (demandes, signaux, mesures étrangères, PGR, CRPS). */
const READ_RSD: RoleCode[] = [...READ, 'qp_rsd'];
const PSQ: RoleCode[] = ['pv_head', 'medical_reviewer'];

/** Catalogue des permissions de M2 (§4). */
export const M2_PERMISSIONS = [
  // Référentiel et calendriers
  perm('m2.reference.read', ['admin_system', ...READ]),
  perm('m2.reference.manage', ['pv_head', 'pv_specialist']),
  perm('m2.schedule.approve', ['pv_head']),
  // Jeux d'exposition
  perm('m2.exposure.read', READ),
  perm('m2.exposure.manage', ['pv_specialist', 'regulatory_affairs']),
  perm('m2.exposure.validate', ['pv_head']),
  // RSA et RSSP
  perm('m2.report.read', READ),
  perm('m2.report.edit', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  perm('m2.report.review_sign', PSQ),
  perm('m2.report.approve', ['pv_head']),
  /** Gel des données (système ou pv_head). */
  perm('m2.report.lock', ['pv_head']),
  // Demandes de Santé Canada
  perm('m2.hc_request.read', READ_RSD),
  perm('m2.hc_request.manage', ['pv_head', 'pv_specialist', 'regulatory_affairs']),
  // Soumissions via M6 (RSA, RSSP, avis, PGR ; INT-02)
  perm('m2.submission.transmit', ['pv_head', 'regulatory_affairs']),
  // Signaux
  perm('m2.signal.read', READ_RSD),
  /** `qp_rsd` : substances désignées seulement. */
  perm('m2.signal.create', ['pv_head', 'pv_specialist', 'medical_reviewer', 'qp_rsd'], ['qp_rsd']),
  perm('m2.signal.validate', PSQ),
  perm('m2.signal.decide', ['pv_head']),
  perm('m2.signal.action_manage', ['pv_head', 'pv_specialist']),
  perm('m2.detection_rule.manage', ['pv_head']),
  perm('m2.detection_run.execute', ['pv_specialist']),
  perm('m2.detection_run.review', PSQ),
  perm('m2.meeting.read', READ_RSD),
  perm('m2.meeting.manage', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  // Autorités et mesures étrangères
  perm('m2.foreign_authority.read', READ),
  /** `admin_system` : paramétrage technique seulement (méthode, URL). */
  perm('m2.foreign_authority.manage', ['admin_system', 'pv_head'], ['admin_system']),
  perm('m2.foreign_watch.review', ['pv_specialist']),
  perm('m2.foreign_action.read', READ_RSD),
  perm('m2.foreign_action.triage', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  perm('m2.foreign_action.assess', PSQ),
  // Avis (72 h, changement important)
  perm('m2.notice.edit', ['pv_head', 'pv_specialist', 'medical_reviewer']),
  perm('m2.notice.sign', ['pv_head']),
  // PGR
  perm('m2.rmp.read', READ_RSD),
  perm('m2.rmp.edit', ['pv_head', 'pv_specialist', 'medical_reviewer', 'regulatory_affairs']),
  perm('m2.rmp.approve', ['pv_head']),
  perm('m2.commitment.edit', [
    'pv_head',
    'pv_specialist',
    'medical_reviewer',
    'regulatory_affairs',
  ]),
  // Communications sur les risques
  perm('m2.risk_comm.read', READ_RSD),
  perm('m2.risk_comm.edit', ['pv_head', 'pv_specialist', 'medical_reviewer', 'regulatory_affairs']),
  perm('m2.risk_comm.sign', ['pv_head']),
  perm('m2.risk_comm.transmit', ['regulatory_affairs']),
  // Restitution
  perm('m2.dashboard.read', ['admin_system', ...READ_RSD]),
  perm('m2.audit.read', ['admin_system', 'pv_head', 'qa', 'read_only_auditor']),
  perm('m2.inspection_package.generate', ['pv_head', 'qa']),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  perm('m2.aggregate.read', []),
] as const satisfies readonly M2PermissionDef[];

/** Code d'une permission de M2. */
export type M2PermissionCode = (typeof M2_PERMISSIONS)[number]['code'];

/** Codes des permissions de M2. */
export const M2_PERMISSION_CODES: readonly string[] = M2_PERMISSIONS.map((p) => p.code);

// ───────────────────────────── Indicateurs de configuration ─────────────────────────────

/** Indicateur de M2 : {@link FeatureFlagDef} + nom du paramètre dans la spec (camelCase). */
export interface M2FeatureFlagDef extends FeatureFlagDef {
  /** Nom du paramètre tel qu'écrit dans la spec (ex. `m2.asr.finalizeDays`). */
  specName: string;
  rationale: string;
}

const flag = (
  key: `m2.${string}`,
  specName: string,
  prudentDefault: FeatureFlagDef['prudentDefault'],
  rationale: string,
  openQuestion?: string,
): M2FeatureFlagDef => ({
  key,
  specName,
  prudentDefault,
  descriptionKey: `m2.flags.${key.slice('m2.'.length).replace(/\./g, '_')}`,
  approverRole: 'pv_head',
  ...(openQuestion ? { openQuestion } : {}),
  rationale,
});

/**
 * Indicateurs de configuration de M2, déclarés au manifeste (INT-15). Les clés sont en
 * `snake_case` (format `<module>.<flag>` du socle) ; `specName` garde le nom camelCase de la spec.
 * Les références `Q-NN` renvoient aux questions ouvertes du §15 de la spec M2.
 */
export const M2_FEATURE_FLAGS: readonly M2FeatureFlagDef[] = [
  flag('m2.asr.finalize_days', 'm2.asr.finalizeDays', 70, 'ICH E2C(R2) : 70 j (90 j si > 12 mois)'),
  flag(
    'm2.hc_request.provisional_days',
    'm2.hcRequest.provisionalDays',
    30,
    'échéance provisoire sans date dans la lettre (à confirmer)',
  ),
  flag(
    'm2.sig_change.target_hours',
    'm2.sigChange.targetHours',
    72,
    '« sans tarder » : 72 h provisoires',
    'Q-04',
  ),
  flag(
    'm2.foreign.follow_up_days',
    'm2.foreign.followUpDays',
    30,
    'cible interne, aucun délai réglementaire',
    'Q-13',
  ),
  flag(
    'm2.hprc.use_business_days',
    'm2.hprc.useBusinessDays',
    false,
    'jours civils (plus courts) tant que les jours ouvrables ne sont pas confirmés',
  ),
  flag(
    'm2.qhp_roles',
    'm2.qhpRoles',
    ['medical_reviewer', 'pv_head'],
    'repli tant qu’aucune désignation PSQ (qhp) n’existe (DC-M2-04)',
    'Q-14',
  ),
  flag(
    'm2.cvdb.enabled',
    'm2.cvdb.enabled',
    false,
    'disproportionnalité Canada Vigilance désactivée par défaut',
  ),
  flag(
    'm2.detection.disproportionality_enabled',
    'm2.detection.disproportionalityEnabled',
    false,
    'PRR et ROR désactivés par défaut (M2-12)',
  ),
  flag(
    'm2.foreign.awareness_includes_third_party',
    'm2.foreign.awarenessIncludesThirdParty',
    true,
    'heure 0 dès la connaissance par le tiers mandaté (prudence)',
    'Q-05',
  ),
];
