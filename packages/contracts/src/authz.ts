/**
 * Autorisation : rôles RBAC, permissions, politiques ABAC (M0 §4, §7.1.3 ; implémentation
 * `packages/identity`).
 *
 * Une permission s'écrit `<module>.<ressource>.<action>` où `<module>` vaut `core` pour M0 et
 * `m1` … `m7` pour les autres modules. Une politique ABAC peut seulement **restreindre** une
 * permission RBAC, jamais l'élargir ; la décision est `deny` par défaut.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type {
  Actor,
  EntityRef,
  IsoInstant,
  JsonValue,
  ModuleCode,
  RequestContext,
  UUID,
} from './common.js';

/**
 * Les 11 rôles RBAC (`01_architecture.md` §6, `04_registres_transverses.md` §5.1) : 8 rôles de
 * base, plus `employee` (INT-13), `privacy_officer` (DC-M7-01) et `executive_reader` (CR-M5-03).
 * Les désignations réglementaires (`rp`, `qp`, `qhp`…) ne sont pas des rôles RBAC
 * (`RegulatoryRole`).
 */
export const ROLE_CODES = [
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

/** Code d'un rôle RBAC. */
export type RoleCode = (typeof ROLE_CODES)[number];

/** Schéma d'un {@link RoleCode}. */
export const roleCodeSchema = z.enum(ROLE_CODES);

/** Définition d'un rôle RBAC (`04_registres_transverses.md` §5.1). */
export interface RoleDef {
  code: RoleCode;
  /** Rôle privilégié : son attribution exige une seconde approbation. */
  privileged: boolean;
  /** Rôle attribué automatiquement à tout compte humain actif (`employee`). */
  automatic?: boolean;
  /** Le rôle ne permet aucune écriture ni signature (lecture seule). */
  readOnly?: boolean;
  labelKey: string;
}

/** Rôles RBAC et leur caractère privilégié (`04_registres_transverses.md` §5.1). */
export const ROLE_DEFINITIONS: readonly RoleDef[] = [
  { code: 'admin_system', privileged: true, labelKey: 'roles.admin_system' },
  { code: 'pv_head', privileged: true, labelKey: 'roles.pv_head' },
  { code: 'pv_specialist', privileged: false, labelKey: 'roles.pv_specialist' },
  { code: 'qp_rsd', privileged: true, labelKey: 'roles.qp_rsd' },
  { code: 'qa', privileged: true, labelKey: 'roles.qa' },
  { code: 'regulatory_affairs', privileged: false, labelKey: 'roles.regulatory_affairs' },
  { code: 'medical_reviewer', privileged: false, labelKey: 'roles.medical_reviewer' },
  {
    code: 'read_only_auditor',
    privileged: false,
    readOnly: true,
    labelKey: 'roles.read_only_auditor',
  },
  { code: 'employee', privileged: false, automatic: true, labelKey: 'roles.employee' },
  { code: 'privacy_officer', privileged: true, labelKey: 'roles.privacy_officer' },
  {
    code: 'executive_reader',
    privileged: false,
    readOnly: true,
    labelKey: 'roles.executive_reader',
  },
];

/** Rôles qui ne signent jamais (aucune signification ; M0 §4.1, 04 §5.1). */
export const NON_SIGNING_ROLES: readonly RoleCode[] = [
  'admin_system',
  'read_only_auditor',
  'executive_reader',
];

/** Durée maximale d'un compte inspecteur `read_only_auditor`, en jours (M0 §4.1). */
export const INSPECTOR_MAX_ACCESS_DAYS = 30;

/** Préfixe de permission d'un module : `core` pour M0, sinon le code du module. */
export function permissionPrefixFor(module: ModuleCode): string {
  return module === 'm0' ? 'core' : module;
}

/** Format d'un code de permission : `<core|m1…m7>.<ressource>.<action>`, en `snake_case`. */
export const PERMISSION_CODE_PATTERN = /^(core|m[1-8])\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

/** Schéma d'un code de permission. */
export const permissionCodeSchema = z
  .string()
  .regex(PERMISSION_CODE_PATTERN, 'permission invalide');

/** Déclaration d'une permission dans le manifeste d'un module. */
export interface PermissionDef {
  /** Ex. `m1.case.submit`. */
  code: string;
  labelKey: string;
  /** Rôles qui reçoivent la permission par défaut (politiques ABAC éventuelles en sus). */
  defaultRoles: string[];
  /** Rôles de `defaultRoles` dont l'accès est restreint par une politique ABAC (◐). */
  conditionalRoles?: string[];
}

/** Schéma d'une {@link PermissionDef}. */
export const permissionDefSchema = z
  .object({
    code: permissionCodeSchema,
    labelKey: z.string().min(1),
    defaultRoles: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)),
    /** Rôles de `defaultRoles` restreints par une politique ABAC (◐). */
    conditionalRoles: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).optional(),
  })
  .strict();

/** Permission du catalogue M0 : rôles par défaut et rôles soumis à une condition ABAC (◐). */
export interface CorePermissionDef extends PermissionDef {
  /** Rôles de `defaultRoles` dont l'accès est restreint par une politique (◐ de la matrice §4.2). */
  conditionalRoles?: RoleCode[];
}

/** Codes des permissions de M0. */
export const CORE_PERMISSION_CODES = [
  'core.user.manage',
  'core.role.assign',
  'core.role.approve',
  'core.access.report',
  'core.audit.read',
  'core.audit.export',
  'core.audit.verify_chain',
  'core.pii.unmask',
  'core.document.read',
  'core.document.create',
  'core.document.edit',
  'core.document.review',
  'core.document.approve',
  'core.document.export',
  'core.document.retire',
  'core.legal_hold.manage',
  'core.disposal.request',
  'core.disposal.approve',
  'core.template.manage',
  'core.import.run',
  'core.import.review',
  'core.search.use',
  'core.referential.read',
  'core.referential.write',
  'core.deadline.read',
  'core.deadline.waive',
  'core.task.assign',
  'core.settings.propose',
  'core.settings.approve',
  'core.flags.propose',
  'core.flags.approve',
  'core.holiday.manage',
  'core.system.info',
  'core.aggregate.read',
  'core.inspection.manage',
  'core.transfer_authorization.manage',
] as const;

/** Code d'une permission de M0. */
export type CorePermissionCode = (typeof CORE_PERMISSION_CODES)[number];

const ALL_BASE: RoleCode[] = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
];
const AUTHORS: RoleCode[] = [
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
];

function perm(
  code: CorePermissionCode,
  defaultRoles: RoleCode[],
  conditionalRoles?: RoleCode[],
): CorePermissionDef {
  return {
    code,
    labelKey: `permissions.${code}`,
    defaultRoles: [...defaultRoles],
    ...(conditionalRoles ? { conditionalRoles: [...conditionalRoles] } : {}),
  };
}

/**
 * Catalogue des permissions de M0 : transcription de la matrice rôle × action (M0 §4.2).
 * ✔ et ◐ donnent la permission par défaut ; ◐ est en outre listé dans `conditionalRoles`
 * (la condition est une politique ABAC enregistrée par M0).
 */
export const CORE_PERMISSIONS: readonly CorePermissionDef[] = [
  perm('core.user.manage', ['admin_system']),
  perm('core.role.assign', ['admin_system', 'pv_head', 'qp_rsd', 'qa'], ['pv_head', 'qp_rsd']),
  perm('core.role.approve', ['pv_head', 'qa'], ['pv_head']),
  perm('core.access.report', ['admin_system', 'pv_head', 'qp_rsd', 'qa', 'read_only_auditor']),
  perm(
    'core.audit.read',
    [...ALL_BASE, 'privacy_officer'],
    [
      'admin_system',
      'pv_specialist',
      'qp_rsd',
      'regulatory_affairs',
      'medical_reviewer',
      'privacy_officer',
    ],
  ),
  perm('core.audit.export', ['pv_head', 'qp_rsd', 'qa', 'read_only_auditor']),
  perm('core.audit.verify_chain', ['admin_system', 'qa', 'read_only_auditor']),
  perm(
    'core.pii.unmask',
    ['pv_head', 'pv_specialist', 'qa', 'medical_reviewer', 'read_only_auditor', 'privacy_officer'],
    ['qa', 'read_only_auditor', 'privacy_officer'],
  ),
  perm('core.document.read', ALL_BASE, ['admin_system', 'read_only_auditor']),
  perm('core.document.create', AUTHORS),
  perm('core.document.edit', AUTHORS),
  perm('core.document.review', AUTHORS),
  perm(
    'core.document.approve',
    ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs', 'medical_reviewer'],
    ['regulatory_affairs', 'medical_reviewer'],
  ),
  perm('core.document.export', [...AUTHORS, 'read_only_auditor'], ['read_only_auditor']),
  perm('core.document.retire', ['pv_head', 'qp_rsd', 'qa'], ['pv_head', 'qp_rsd']),
  perm('core.legal_hold.manage', ['pv_head', 'qp_rsd', 'qa']),
  perm('core.disposal.request', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('core.disposal.approve', ['pv_head', 'qp_rsd', 'qa']),
  perm('core.template.manage', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('core.import.run', ['pv_head', 'pv_specialist', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('core.import.review', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('core.search.use', [...ALL_BASE, 'executive_reader'], ['admin_system', 'executive_reader']),
  perm('core.referential.read', [...ALL_BASE, 'executive_reader']),
  perm(
    'core.referential.write',
    ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs'],
    ['pv_head', 'qp_rsd'],
  ),
  perm('core.deadline.read', [...ALL_BASE, 'executive_reader']),
  perm('core.deadline.waive', ['pv_head', 'qp_rsd', 'qa'], ['qp_rsd']),
  perm('core.task.assign', ['pv_head', 'qp_rsd', 'qa', 'regulatory_affairs']),
  perm('core.settings.propose', ['admin_system']),
  perm('core.settings.approve', ['pv_head', 'qp_rsd', 'qa'], ['qp_rsd']),
  perm('core.flags.propose', ['admin_system']),
  perm('core.flags.approve', ['pv_head', 'qa']),
  perm('core.holiday.manage', ['admin_system', 'qa']),
  perm('core.system.info', ['admin_system', 'qa', 'read_only_auditor']),
  /** Compte de service de M8 (API d'agrégats, DC-M8-02) : aucun rôle humain. */
  perm('core.aggregate.read', []),
  perm('core.inspection.manage', ['pv_head', 'qp_rsd', 'qa']),
  perm('core.transfer_authorization.manage', ['pv_head', 'qa', 'privacy_officer'], ['pv_head']),
];

/** Ressource évaluée par une décision d'autorisation. */
export interface AuthzResource {
  entity?: EntityRef;
  attributes?: Record<string, JsonValue>;
}

/** Ligne du rapport des utilisateurs autorisés (REQ-M0-012). */
export interface AuthorizedUserRow {
  userId: UUID;
  displayName: string;
  email: string;
  roles: { code: string; validFrom: IsoInstant; validTo?: IsoInstant; approvedBy?: UUID }[];
  status: string;
  lastLoginAt?: IsoInstant;
}

/**
 * Service d'autorisation (implémentation `packages/identity`).
 * NestJS : `@RequirePermission('m1.case.submit')` + `PermissionGuard` ; Next.js : `<Can permission="…">`.
 */
export interface AuthzService {
  /** Décision RBAC puis ABAC ; `false` par défaut. */
  can(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<boolean>;
  /** Comme `can`, mais lève `BiovigilError('FORBIDDEN')`. */
  assert(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<void>;
  /** Liste des utilisateurs autorisés à une date donnée (REQ-M0-012). */
  listAuthorizedUsers(asOf?: IsoInstant): Promise<AuthorizedUserRow[]>;
}

/** Politique ABAC déclarée par un module (enregistrée dans le `PolicyRegistry`). */
export interface PolicyDef {
  permission: string;
  /** Peut seulement restreindre : retourne `false` pour refuser. */
  evaluate(input: {
    actor: Actor;
    entity?: EntityRef;
    attributes?: Record<string, JsonValue>;
  }): boolean | Promise<boolean>;
  descriptionKey: string;
}
