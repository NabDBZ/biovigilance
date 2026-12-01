/**
 * Permissions de M3 (`M3_veille_bibliographique.md` §4 ; matrice globale 04 §5.2) et
 * indicateurs de configuration de M3 (gérés par M0, INT-15).
 *
 * PSQ = `medical_reviewer` ou `pv_head` (liste `m3.qhp_roles`). Séparation des tâches bloquante
 * (politiques ABAC de M3-03 et M3-13) : le réviseur du contrôle qualité n'est pas l'auteur de la
 * décision de niveau 1 ; l'approbateur d'une stratégie n'en est pas l'auteur. Le compte de
 * service M2 reçoit `m3.period_summary.read` par attribution.
 *
 * @packageDocumentation
 */
import type { PermissionDef, RoleCode } from '../authz.js';
import type { FeatureFlagDef } from '../manifest.js';

/** Permission de M3 : rôles par défaut et rôles soumis à une condition ABAC. */
export interface M3PermissionDef extends PermissionDef {
  defaultRoles: RoleCode[];
  conditionalRoles?: RoleCode[];
}

function perm<C extends `m3.${string}`>(
  code: C,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): M3PermissionDef & { code: C } {
  return {
    code,
    labelKey: `m3.permissions.${code.slice('m3.'.length)}`,
    defaultRoles,
    ...(conditionalRoles ? { conditionalRoles } : {}),
  };
}

const PV: RoleCode[] = ['pv_head', 'pv_specialist', 'medical_reviewer'];
const PSQ: RoleCode[] = ['pv_head', 'medical_reviewer'];

/** Catalogue des permissions de M3 (§4). */
export const M3_PERMISSIONS = [
  // Sources
  perm('m3.source.read', ['admin_system', ...PV, 'qa', 'read_only_auditor']),
  /** `admin_system` : paramétrage technique (clés API) ; `pv_head` : §7. */
  perm('m3.source.manage', ['admin_system', 'pv_head'], ['admin_system']),
  // Stratégies
  perm('m3.strategy.read', [...PV, 'regulatory_affairs', 'qa', 'read_only_auditor']),
  perm('m3.strategy.edit', PV),
  perm('m3.strategy.approve', ['pv_head']),
  // Exécutions et imports
  perm('m3.run.read', ['admin_system', ...PV, 'qa', 'read_only_auditor']),
  /** `admin_system` : relance technique seulement. */
  perm('m3.run.execute', ['admin_system', 'pv_head', 'pv_specialist'], ['admin_system']),
  perm('m3.run.import', PV),
  perm('m3.local_source.review', PV),
  // Articles et tri
  /** `qp_rsd` : substances désignées seulement. */
  perm('m3.article.read', [...PV, 'qa', 'qp_rsd', 'read_only_auditor'], ['qp_rsd']),
  perm('m3.article.create', PV),
  perm('m3.screening.decide', PV),
  perm('m3.outcome.propose', PV),
  perm('m3.outcome.confirm', PSQ),
  perm('m3.day0.override', PSQ),
  perm('m3.handoff.retry', ['pv_specialist']),
  perm('m3.qc.review', [...PV, 'qa']),
  // Textes intégraux et licences (§3.5)
  perm('m3.copy.upload', PV),
  perm('m3.copy.view', [...PV, 'qa', 'read_only_auditor']),
  perm('m3.copy.share_hc', ['pv_head', 'regulatory_affairs']),
  perm('m3.licence.read', [...PV, 'regulatory_affairs', 'qa', 'read_only_auditor']),
  perm('m3.licence.manage', ['pv_head', 'regulatory_affairs']),
  // Restitution et comptes de service
  perm('m3.period_summary.read', [...PV, 'qa', 'read_only_auditor']),
  perm('m3.kpi.read', [
    'admin_system',
    ...PV,
    'regulatory_affairs',
    'qa',
    'qp_rsd',
    'read_only_auditor',
  ]),
  perm('m3.evidence_package.generate', ['pv_head', 'qa']),
  perm('m3.audit.read', ['admin_system', 'pv_head', 'qa', 'read_only_auditor']),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  perm('m3.aggregate.read', []),
] as const satisfies readonly M3PermissionDef[];

/** Code d'une permission de M3. */
export type M3PermissionCode = (typeof M3_PERMISSIONS)[number]['code'];

/** Codes des permissions de M3. */
export const M3_PERMISSION_CODES: readonly string[] = M3_PERMISSIONS.map((p) => p.code);

/** Indicateur de M3 : {@link FeatureFlagDef} + nom du paramètre dans la spec. */
export interface M3FeatureFlagDef extends FeatureFlagDef {
  specName: string;
  rationale: string;
}

const flag = (
  key: `m3.${string}`,
  specName: string,
  prudentDefault: FeatureFlagDef['prudentDefault'],
  rationale: string,
  openQuestion?: string,
): M3FeatureFlagDef => ({
  key,
  specName,
  prudentDefault,
  descriptionKey: `m3.flags.${key.slice('m3.'.length).replace(/\./g, '_')}`,
  approverRole: 'pv_head',
  ...(openQuestion ? { openQuestion } : {}),
  rationale,
});

/** Indicateurs de M3 (INT-15) ; `Q-NN` renvoie au §15 de la spec M3. */
export const M3_FEATURE_FLAGS: readonly M3FeatureFlagDef[] = [
  flag(
    'm3.day0.policy',
    'm3.day0.policy',
    'retrieval',
    'jour 0 = disponibilité de la notice (prudent)',
    'Q-01',
  ),
  flag(
    'm3.fulltext.indexing',
    'm3.fulltext.indexing',
    false,
    'droits d’auteur : titre et résumé seulement',
    'Q-06',
  ),
  flag(
    'm3.qhp_roles',
    'm3.qhpRoles',
    ['medical_reviewer', 'pv_head'],
    'repli tant qu’aucune désignation PSQ (qhp) n’existe',
  ),
  flag(
    'm3.search.default_frequency_days',
    'frequencyDays',
    7,
    'fréquence la plus courte des deux options (7 ou 14 j)',
    'Q-04',
  ),
  flag(
    'm3.qc.sample_rate',
    'm3.qc.sampleRate',
    0.1,
    'échantillon de 10 % à valider en SOP',
    'Q-07',
  ),
  flag(
    'm3.attribution.licensor_brand_presumed_own',
    'attributeProduct (étape 4)',
    true,
    'marque du concédant pour un produit identique : présumé Biomed (prudent)',
    'Q-02',
  ),
  flag(
    'm3.fulltext.late_request_requires_justification',
    'M3_LIT_FULLTEXT_REQUEST',
    true,
    'justification si la demande de texte intégral dépasse le délai (à confirmer)',
    'Q-01',
  ),
];
