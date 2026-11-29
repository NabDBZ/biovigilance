/**
 * Attributions de rôles (M0 P1, §4.1 ; REQ-M0-008, 011, 016) : demande, **double approbation**
 * des rôles privilégiés (seconde personne, jamais le demandeur ni le bénéficiaire), révocation.
 * Chaque écriture est auditée (`audit.record` dans la transaction) et publie son événement
 * (`core.user.role_requested` / `role_granted` / `role_revoked`).
 *
 * Séparation des tâches : pas d'auto-attribution ; l'admin système ne cumule aucun rôle métier
 * (flag `sod.admin_separated_from_business`, activé par défaut) ; compte inspecteur à durée
 * limitée (≤ 30 jours). Option `rbac.require_training_attestation` (REQ-M0-008).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  INSPECTOR_MAX_ACCESS_DAYS,
  coreUserRoleGranted,
  coreUserRoleRequested,
  coreUserRoleRevoked,
  type AuditService,
  type AuthzService,
  type EntityRef,
  type EntityTypeDef,
  type EventBus,
  type JsonValue,
  type ModuleCode,
  type RequestContext,
  type RoleCode,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { PrismaClient, UserRoleAssignment } from '@prisma/client';
import { prudentFlags, type FlagReader } from './core-policies.js';
import { isPrivilegedRole, isRoleCode } from './role-catalog.js';

/** Entité d'audit d'une attribution. */
export const ROLE_ASSIGNMENT_ENTITY_TYPE = 'user_role_assignment';

/**
 * Types d'entités de l'identité à déclarer dans le manifeste de M0 (aucune PII : identifiants et
 * codes seulement). Réglementés : motif obligatoire, jamais de suppression physique.
 */
export const IDENTITY_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm0',
    type: ROLE_ASSIGNMENT_ENTITY_TYPE,
    labelKey: 'entities.m0.user_role_assignment',
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_ACCESS_RECORDS',
    urlPath: (id) => `/admin/users?assignment=${id}`,
    searchable: false,
  },
  {
    module: 'm0',
    type: 'role',
    labelKey: 'entities.m0.role',
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_ACCESS_RECORDS',
    urlPath: (id) => `/admin/roles/${id}`,
    searchable: false,
  },
];

/** Rôles compatibles avec `admin_system` (aucun rôle métier ; 04 §5.1). */
const ADMIN_COMPATIBLE: readonly string[] = ['admin_system', 'employee'];

/** Demande d'attribution. */
export interface RoleAssignmentRequest {
  userId: string;
  roleCode: string;
  scope?: { module?: ModuleCode; productId?: string };
  validTo?: string;
  trainingEvidenceDocumentId?: string;
  reason: string;
}

/** Vue d'une attribution (schéma `roleAssignmentViewSchema`). */
export interface RoleAssignmentView {
  id: UUID;
  userId: UUID;
  roleCode: RoleCode;
  scope?: { module?: ModuleCode; productId?: UUID };
  validFrom: string;
  validTo?: string;
  requestedBy: UUID;
  approvedBy?: UUID;
  state: 'pending_approval' | 'active' | 'revoked' | 'expired';
  trainingEvidenceDocumentId?: UUID;
}

/** Dépendances. */
export interface RoleAssignmentServiceDeps {
  db: PrismaClient;
  authz: AuthzService;
  audit: AuditService;
  events: EventBus;
  flags?: FlagReader;
  now?: () => Date;
}

/** Service des attributions de rôles. */
export class RoleAssignmentService {
  private readonly flags: FlagReader;
  private readonly now: () => Date;

  constructor(private readonly deps: RoleAssignmentServiceDeps) {
    this.flags = deps.flags ?? prudentFlags;
    this.now = deps.now ?? (() => new Date());
  }

  /** Vue d'une attribution. */
  view(row: UserRoleAssignment, privileged = isPrivilegedRole(row.roleCode)): RoleAssignmentView {
    const now = this.now();
    const state = row.revokedAt
      ? 'revoked'
      : row.validTo && row.validTo <= now
        ? 'expired'
        : privileged && !row.approvedBy
          ? 'pending_approval'
          : 'active';
    const scope = {
      ...(row.scopeModule ? { module: row.scopeModule as ModuleCode } : {}),
      ...(row.scopeProductId ? { productId: row.scopeProductId as UUID } : {}),
    };
    return {
      id: row.id as UUID,
      userId: row.userId as UUID,
      roleCode: row.roleCode as RoleCode,
      ...(Object.keys(scope).length > 0 ? { scope } : {}),
      validFrom: row.validFrom.toISOString(),
      ...(row.validTo ? { validTo: row.validTo.toISOString() } : {}),
      requestedBy: row.requestedBy as UUID,
      ...(row.approvedBy ? { approvedBy: row.approvedBy as UUID } : {}),
      state,
      ...(row.trainingEvidenceDocumentId
        ? { trainingEvidenceDocumentId: row.trainingEvidenceDocumentId as UUID }
        : {}),
    };
  }

  /** Demande un rôle (actif immédiatement s'il n'est pas privilégié, sinon en attente). */
  async request(ctx: RequestContext, input: RoleAssignmentRequest): Promise<RoleAssignmentView> {
    const { db } = this.deps;
    const now = this.now();
    if (!isRoleCode(input.roleCode)) {
      throw new BiovigilError('VALIDATION', 'errors.roles.unknown_role', {
        roleCode: input.roleCode,
      });
    }
    const roleCode = input.roleCode;
    if (input.userId === ctx.actor.id) {
      throw new BiovigilError('FORBIDDEN', 'errors.roles.self_assignment');
    }
    await this.deps.authz.assert(ctx, 'core.role.assign', {
      entity: userRef(input.userId),
      attributes: { roleCode, assigneeId: input.userId, requestedBy: ctx.actor.id },
    });
    const user = await db.user.findUnique({ where: { id: input.userId } });
    if (!user) throw new BiovigilError('NOT_FOUND', 'errors.users.not_found');
    if (user.isServiceAccount) {
      throw new BiovigilError('VALIDATION', 'errors.roles.service_account_no_role');
    }
    if (user.status === 'deactivated') {
      throw new BiovigilError('INVALID_STATE', 'errors.users.deactivated');
    }
    const validTo = input.validTo ? new Date(input.validTo) : undefined;
    if (validTo && validTo <= now) {
      throw new BiovigilError('VALIDATION', 'errors.roles.valid_to_past');
    }
    if (roleCode === 'read_only_auditor') {
      const max = now.getTime() + INSPECTOR_MAX_ACCESS_DAYS * 86_400_000;
      if (!validTo || validTo.getTime() > max) {
        throw new BiovigilError('VALIDATION', 'errors.roles.inspector_access_period', {
          maxDays: INSPECTOR_MAX_ACCESS_DAYS,
        });
      }
    }
    if (
      !input.trainingEvidenceDocumentId &&
      (await this.flags('rbac.require_training_attestation'))
    ) {
      throw new BiovigilError('VALIDATION', 'errors.roles.training_evidence_required');
    }
    const current = await db.userRoleAssignment.findMany({
      where: {
        userId: input.userId,
        revokedAt: null,
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
    });
    if (
      current.some(
        (a) =>
          a.roleCode === roleCode &&
          (a.scopeModule ?? null) === (input.scope?.module ?? null) &&
          (a.scopeProductId ?? null) === (input.scope?.productId ?? null),
      )
    ) {
      throw new BiovigilError('CONFLICT', 'errors.roles.already_assigned', { roleCode });
    }
    if (await this.flags('sod.admin_separated_from_business')) {
      const held = current.map((a) => a.roleCode);
      const clash =
        roleCode === 'admin_system'
          ? held.some((r) => !ADMIN_COMPATIBLE.includes(r))
          : !ADMIN_COMPATIBLE.includes(roleCode) && held.includes('admin_system');
      if (clash) throw new BiovigilError('CONFLICT', 'errors.roles.admin_separation', { roleCode });
    }
    const privileged = isPrivilegedRole(roleCode);
    return db.$transaction(async (prisma) => {
      const row = await prisma.userRoleAssignment.create({
        data: {
          userId: input.userId,
          roleCode,
          scopeModule: input.scope?.module ?? null,
          scopeProductId: input.scope?.productId ?? null,
          validFrom: now,
          validTo: validTo ?? null,
          requestedBy: ctx.actor.id,
          trainingEvidenceDocumentId: input.trainingEvidenceDocumentId ?? null,
        },
      });
      const view = this.view(row, privileged);
      const txCtx = { ...ctx, tx: prisma as unknown as TxClient };
      await this.deps.audit.record(txCtx, {
        action: privileged ? 'create' : 'grant',
        entity: assignmentRef(row.id),
        after: auditState(view),
        reason: input.reason,
        metadata: { roleCode, privileged, pendingApproval: privileged },
      });
      const payload = eventPayload(view);
      await this.deps.events.publish(txCtx, coreUserRoleRequested, payload);
      if (!privileged) await this.deps.events.publish(txCtx, coreUserRoleGranted, payload);
      return view;
    });
  }

  /** Approuve un rôle privilégié en attente (seconde personne). */
  async approve(ctx: RequestContext, id: string, reason: string): Promise<RoleAssignmentView> {
    const { db } = this.deps;
    const row = await db.userRoleAssignment.findUnique({ where: { id } });
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.roles.assignment_not_found');
    await this.deps.authz.assert(ctx, 'core.role.approve', {
      entity: assignmentRef(row.id),
      attributes: {
        roleCode: row.roleCode,
        assigneeId: row.userId,
        requestedBy: row.requestedBy,
      },
    });
    const before = this.view(row);
    if (before.state !== 'pending_approval') {
      throw new BiovigilError('INVALID_STATE', 'errors.roles.not_pending', { state: before.state });
    }
    return db.$transaction(async (prisma) => {
      // Mise à jour conditionnelle : une approbation concurrente ne peut pas réussir deux fois.
      const updated = await prisma.userRoleAssignment.updateMany({
        where: { id, approvedBy: null, revokedAt: null },
        data: { approvedBy: ctx.actor.id },
      });
      if (updated.count !== 1) throw new BiovigilError('CONFLICT', 'errors.roles.not_pending');
      const after = this.view(await prisma.userRoleAssignment.findUniqueOrThrow({ where: { id } }));
      const txCtx = { ...ctx, tx: prisma as unknown as TxClient };
      await this.deps.audit.record(txCtx, {
        action: 'grant',
        entity: assignmentRef(id),
        before: auditState(before),
        after: auditState(after),
        reason,
        approvedBy: ctx.actor.id,
        metadata: { roleCode: row.roleCode },
      });
      await this.deps.events.publish(txCtx, coreUserRoleGranted, eventPayload(after));
      return after;
    });
  }

  /** Révoque une attribution (en attente ou active). */
  async revoke(ctx: RequestContext, id: string, reason: string): Promise<RoleAssignmentView> {
    const { db } = this.deps;
    const row = await db.userRoleAssignment.findUnique({ where: { id } });
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.roles.assignment_not_found');
    await this.deps.authz.assert(ctx, 'core.role.assign', {
      entity: assignmentRef(row.id),
      attributes: { roleCode: row.roleCode, assigneeId: row.userId, requestedBy: ctx.actor.id },
    });
    const before = this.view(row);
    if (before.state === 'revoked') {
      throw new BiovigilError('INVALID_STATE', 'errors.roles.already_revoked');
    }
    return db.$transaction(async (prisma) => {
      const updated = await prisma.userRoleAssignment.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: this.now(), revokedBy: ctx.actor.id, revokeReason: reason },
      });
      if (updated.count !== 1) throw new BiovigilError('CONFLICT', 'errors.roles.already_revoked');
      const after = this.view(await prisma.userRoleAssignment.findUniqueOrThrow({ where: { id } }));
      const txCtx = { ...ctx, tx: prisma as unknown as TxClient };
      await this.deps.audit.record(txCtx, {
        action: 'revoke',
        entity: assignmentRef(id),
        before: auditState(before),
        after: auditState(after),
        reason,
        metadata: { roleCode: row.roleCode },
      });
      await this.deps.events.publish(txCtx, coreUserRoleRevoked, eventPayload(after));
      return after;
    });
  }
}

function userRef(id: string): EntityRef {
  return { module: 'm0', type: 'user', id: id as UUID };
}

function assignmentRef(id: string): EntityRef {
  return { module: 'm0', type: ROLE_ASSIGNMENT_ENTITY_TYPE, id: id as UUID };
}

/** État audité (identifiants et codes seulement). */
function auditState(v: RoleAssignmentView): JsonValue {
  return JSON.parse(JSON.stringify(v)) as JsonValue;
}

function eventPayload(v: RoleAssignmentView) {
  return {
    assignmentId: v.id,
    userId: v.userId,
    roleCode: v.roleCode,
    ...(v.scope ? { scope: v.scope } : {}),
    ...(v.approvedBy ? { approvedBy: v.approvedBy } : {}),
  };
}
