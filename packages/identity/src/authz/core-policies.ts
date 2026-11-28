/**
 * Politiques ABAC de M0 (M0 §4.1-4.2, 04 §5.1).
 *
 * 1. **Conditions de rôle (◐)** : pour une permission de M0, un rôle de `conditionalRoles` ne
 *    l'obtient que si la condition de {@link ROLE_CONDITIONS} est satisfaite par la ressource. Un
 *    acteur qui tient aussi un rôle non conditionnel (✔) n'y est pas soumis.
 * 2. **Politiques transversales** ({@link createCorePolicies}) : séparation des tâches (flags
 *    `sod.*`, activés par défaut), l'admin système et les comptes de service ne signent jamais,
 *    le démasquage des PII exige un motif.
 *
 * @packageDocumentation
 */
import type { RoleCode } from '@biovigil/contracts';
import { bool, isEndpointCheck, str, strList, type PolicyInput } from './attributes.js';
import type { CrossCuttingPolicy } from './policy-registry.js';

/** Condition d'un rôle sur une ressource (hors contrôle d'endpoint). */
export type RoleCondition = (input: PolicyInput) => boolean;

/** Rôles de l'équipe PV dont `pv_head` peut demander l'attribution (« son équipe PV »). */
export const PV_TEAM_ROLES: readonly RoleCode[] = ['pv_specialist', 'medical_reviewer'];

const ownsEntity: RoleCondition = (i) => strList(i, 'ownerUserIds').includes(i.actor.id);
const domainIs =
  (d: string): RoleCondition =>
  (i) =>
    str(i, 'domain') === d;
const metadataOnly: RoleCondition = (i) => str(i, 'view') === 'metadata';

/**
 * Conditions ◐ de la matrice §4.2 (et des rôles ajoutés par 04 §5.1), par permission puis par
 * rôle. Toute paire (permission, rôle) de `CorePermissionDef.conditionalRoles` doit y figurer
 * (vérifié par les tests) ; une paire absente refuse.
 */
export const ROLE_CONDITIONS: Readonly<Record<string, Partial<Record<RoleCode, RoleCondition>>>> = {
  'core.role.assign': {
    pv_head: (i) => PV_TEAM_ROLES.includes(str(i, 'roleCode') as RoleCode),
    qp_rsd: (i) => str(i, 'roleCode') === 'qp_rsd',
  },
  'core.role.approve': {
    pv_head: (i) => str(i, 'roleCode') === 'qa',
  },
  'core.audit.read': {
    admin_system: (i) => bool(i, 'includePii') === false,
    pv_specialist: ownsEntity,
    regulatory_affairs: ownsEntity,
    medical_reviewer: ownsEntity,
    qp_rsd: domainIs('rsd'),
    privacy_officer: domainIs('privacy_incident'),
  },
  'core.pii.unmask': {
    qa: (i) => str(i, 'purpose') === 'investigation',
    privacy_officer: (i) => str(i, 'purpose') === 'investigation',
    // Demande écrite approuvée par `pv_head` (identifiant de l'approbateur, vérifié par le service).
    read_only_auditor: (i) => {
      const by = str(i, 'writtenRequestApprovedBy');
      return by !== undefined && by !== i.actor.id;
    },
  },
  'core.document.read': {
    admin_system: metadataOnly,
    read_only_auditor: (i) => {
      const c = str(i, 'confidentiality');
      return c === 'internal' || c === 'confidential';
    },
  },
  'core.document.approve': {
    regulatory_affairs: domainIs('regulatory'),
    medical_reviewer: domainIs('medical_assessment'),
  },
  'core.document.export': {
    read_only_auditor: (i) => str(i, 'format') === 'pdfa' && bool(i, 'versionSigned') === true,
  },
  'core.document.retire': {
    pv_head: (i) => {
      const by = str(i, 'qaApprovedBy');
      return by !== undefined && by !== i.actor.id;
    },
    qp_rsd: (i) => {
      const by = str(i, 'qaApprovedBy');
      return by !== undefined && by !== i.actor.id;
    },
  },
  'core.search.use': {
    admin_system: metadataOnly,
    executive_reader: (i) =>
      str(i, 'confidentiality') === 'internal' && bool(i, 'signedOnly') === true,
  },
  'core.referential.write': {
    pv_head: (i) => str(i, 'referentialKind') === 'person' && str(i, 'domain') === 'pv',
    qp_rsd: (i) => {
      const k = str(i, 'referentialKind');
      return k === 'substance' || (k === 'person' && str(i, 'domain') === 'rsd');
    },
  },
  'core.deadline.waive': {
    qp_rsd: domainIs('rsd'),
  },
  'core.settings.approve': {
    qp_rsd: domainIs('rsd'),
  },
  'core.transfer_authorization.manage': {
    pv_head: (i) => str(i, 'action') === 'propose',
  },
};

/** Évalue la condition ◐ d'un rôle (refus si la paire n'est pas décrite). */
export function roleConditionHolds(
  permission: string,
  role: RoleCode,
  input: PolicyInput,
): boolean {
  if (isEndpointCheck(input)) return true;
  const cond = ROLE_CONDITIONS[permission]?.[role];
  return cond ? cond(input) === true : false;
}

/**
 * Vrai si la permission correspond à une **signature** ou à une approbation signée : celles que ni
 * l'admin système ni un compte de service ne peuvent exercer (M0 §4.1, 04 §5.1).
 */
export function isSigningPermission(permission: string): boolean {
  if (
    permission === 'core.document.review' ||
    permission === 'core.document.approve' ||
    permission === 'core.disposal.approve'
  ) {
    return true;
  }
  const action = permission.split('.')[2] ?? '';
  return (
    /^m[1-7]$/.test(permission.split('.')[0] ?? '') && /^(sign|review|approve|submit)/.test(action)
  );
}

/** Permissions qui modifient une donnée métier ou démasquent des PII (interdites à l'admin). */
function isBusinessWriteOrUnmask(permission: string): boolean {
  return (
    permission === 'core.pii.unmask' ||
    permission === 'core.document.create' ||
    permission === 'core.document.edit' ||
    permission === 'core.referential.write'
  );
}

/** Permissions d'approbation d'une demande (le demandeur ne peut pas approuver). */
const REQUEST_APPROVALS = new Set([
  'core.role.approve',
  'core.settings.approve',
  'core.flags.approve',
  'core.disposal.approve',
  'core.import.review',
]);

/** Lecture d'un flag (valeur prudente si absent : `true` pour `sod.*`). */
export type FlagReader = (key: string) => Promise<boolean>;

/** Valeur prudente par défaut des flags lus par l'autorisation. */
export const prudentFlags: FlagReader = async (key) => key.startsWith('sod.');

/** Politiques transversales de M0. */
export function createCorePolicies(flags: FlagReader = prudentFlags): CrossCuttingPolicy[] {
  return [
    {
      descriptionKey: 'policies.core.admin_cannot_sign',
      async evaluate(permission, { actor }) {
        if (!actor.roles.includes('admin_system')) return true;
        if (isBusinessWriteOrUnmask(permission)) return false;
        if (!isSigningPermission(permission)) return true;
        return !(await flags('sod.admin_cannot_sign'));
      },
    },
    {
      descriptionKey: 'policies.core.service_accounts_never_sign',
      evaluate(permission, { actor }) {
        return !(actor.kind !== 'user' && isSigningPermission(permission));
      },
    },
    {
      descriptionKey: 'policies.core.author_cannot_review_or_approve',
      async evaluate(permission, input) {
        const author = str(input, 'authorId');
        if (author === undefined || author !== input.actor.id) return true;
        const action = permission.split('.')[2] ?? '';
        if (action.startsWith('review')) return !(await flags('sod.author_cannot_review'));
        if (action.startsWith('approve') || action.startsWith('sign')) {
          return !(await flags('sod.author_cannot_approve'));
        }
        return true;
      },
    },
    {
      descriptionKey: 'policies.core.requester_cannot_approve',
      async evaluate(permission, input) {
        if (!REQUEST_APPROVALS.has(permission)) return true;
        const self =
          str(input, 'requestedBy') === input.actor.id ||
          str(input, 'assigneeId') === input.actor.id;
        return !(self && (await flags('sod.requester_cannot_approve')));
      },
    },
    {
      descriptionKey: 'policies.core.pii_unmask_reason_required',
      evaluate(permission, input) {
        if (permission !== 'core.pii.unmask' || isEndpointCheck(input)) return true;
        return str(input, 'reasonCode') !== undefined;
      },
    },
  ];
}
