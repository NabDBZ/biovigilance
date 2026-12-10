/**
 * Comptes de service (lot M0-15 ; M0 §4.2 ; REQ-M0-011, REQ-M0-013, REQ-M0-016) : identifiants
 * clients OIDC (flux `client_credentials` chez l'IdP), permissions techniques nominatives, actions
 * « pour le compte de » un utilisateur (`onBehalfOf`), jamais de signature.
 *
 * Modèle : un compte de service est un `User` (`is_service_account = true`, `oidc_subject` =
 * identifiant du client OIDC, `oidc_issuer` = émetteur des jetons) ; ses permissions sont portées
 * par un rôle propre `svc_<nom>` (table `roles`, hors des 11 rôles RBAC) attribué par
 * `user_role_assignments` : l'historique des autorisations est conservé (REQ-M0-011) et le compte
 * figure au rapport des accès (REQ-M0-012). Toute écriture est auditée dans sa transaction.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  coreUserDeactivated,
  coreUserProvisioned,
  type Actor,
  type AuditService,
  type AuthzService,
  type EventBus,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { Prisma, PrismaClient, User } from '@prisma/client';
import type { PermissionCatalogLike } from '../authz/role-catalog.js';
import { technicalPermissionProblem } from './permissions.js';

/** Nom technique d'un compte de service (`m6_gateway`, `m8_stats`…). */
export const SERVICE_ACCOUNT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;
/** Préfixe des rôles propres aux comptes de service. */
export const SERVICE_ROLE_PREFIX = 'svc_';

/** Vue d'un compte de service (aucun secret). */
export interface ServiceAccountView {
  id: UUID;
  name: string;
  clientId: string;
  issuer: string;
  status: User['status'];
  permissions: string[];
  /** Rôles propres `svc_…` actifs (identifient le module du compte, jamais une permission). */
  serviceRoles: string[];
}

/** Dépendances. */
export interface ServiceAccountServiceDeps {
  db: PrismaClient;
  authz: AuthzService;
  audit: AuditService;
  events: EventBus;
  /** Catalogue des permissions déclarées (M0 + manifestes). */
  catalog: PermissionCatalogLike;
  now?: () => Date;
}

type Tx = Prisma.TransactionClient;

const userRef = (id: string) => ({ module: 'm0' as const, type: 'user', id: id as UUID });

/** Gestion des comptes de service. */
export class ServiceAccountService {
  private readonly now: () => Date;

  constructor(private readonly deps: ServiceAccountServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  private checkPermissions(permissions: readonly string[]): string[] {
    const unique = [...new Set(permissions)].sort();
    for (const p of unique) {
      const problem = technicalPermissionProblem(p);
      if (problem) {
        throw new BiovigilError('VALIDATION', 'errors.service_accounts.permission_not_technical', {
          permission: p,
          problem,
        });
      }
      if (!this.deps.catalog.hasPermission(p)) {
        throw new BiovigilError('VALIDATION', 'errors.service_accounts.unknown_permission', {
          permission: p,
        });
      }
    }
    return unique;
  }

  private requireReason(reason: string | undefined): string {
    const r = reason?.trim();
    if (!r) throw new BiovigilError('REASON_REQUIRED', 'errors.service_accounts.reason_required');
    return r;
  }

  private async assertManager(ctx: RequestContext, targetId?: string) {
    if (ctx.actor.kind !== 'user') {
      throw new BiovigilError('FORBIDDEN', 'errors.service_accounts.human_manager_required');
    }
    await this.deps.authz.assert(ctx, 'core.user.manage', {
      ...(targetId ? { entity: userRef(targetId) } : {}),
      attributes: { accountKind: 'service' },
    });
  }

  private async load(db: Tx | PrismaClient, id: string) {
    const user = await db.user.findUnique({
      where: { id },
      include: { roleAssignments: { include: { role: true } } },
    });
    if (!user || !user.isServiceAccount) {
      throw new BiovigilError('NOT_FOUND', 'errors.service_accounts.not_found');
    }
    return user;
  }

  private viewOf(user: Awaited<ReturnType<ServiceAccountService['load']>>): ServiceAccountView {
    const now = this.now();
    const active = user.roleAssignments.filter(
      (a) =>
        a.roleCode.startsWith(SERVICE_ROLE_PREFIX) &&
        !a.revokedAt &&
        a.validFrom <= now &&
        (!a.validTo || a.validTo > now),
    );
    return {
      id: user.id as UUID,
      name: user.email.split('@')[0]?.replace(/-/g, '_') ?? '',
      clientId: user.oidcSubject,
      issuer: user.oidcIssuer,
      status: user.status,
      permissions: [...new Set(active.flatMap((a) => a.role.permissions))].sort(),
      serviceRoles: [...new Set(active.map((a) => a.roleCode))].sort(),
    };
  }

  /** Crée un compte de service actif avec ses permissions techniques (audité, publié). */
  async provision(
    ctx: RequestContext,
    input: {
      name: string;
      clientId: string;
      issuer: string;
      permissions: readonly string[];
      reason: string;
    },
  ): Promise<ServiceAccountView> {
    await this.assertManager(ctx);
    const reason = this.requireReason(input.reason);
    if (!SERVICE_ACCOUNT_NAME_PATTERN.test(input.name)) {
      throw new BiovigilError('VALIDATION', 'errors.service_accounts.invalid_name');
    }
    if (!/^[A-Za-z0-9._:-]{3,200}$/.test(input.clientId)) {
      throw new BiovigilError('VALIDATION', 'errors.service_accounts.invalid_client_id');
    }
    const permissions = this.checkPermissions(input.permissions);
    const roleCode = `${SERVICE_ROLE_PREFIX}${input.name}`;
    const { db } = this.deps;
    const existing = await db.user.findFirst({
      where: {
        OR: [
          { oidcIssuer: input.issuer, oidcSubject: input.clientId },
          { email: serviceEmail(input.name) },
        ],
      },
    });
    if (existing || (await db.role.findUnique({ where: { code: roleCode } }))) {
      throw new BiovigilError('CONFLICT', 'errors.service_accounts.already_exists');
    }
    const now = this.now();
    const id = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          oidcIssuer: input.issuer,
          oidcSubject: input.clientId,
          email: serviceEmail(input.name),
          displayName: `Compte de service ${input.name}`,
          status: 'active',
          isServiceAccount: true,
          createdAt: now,
        },
      });
      await tx.role.create({
        data: {
          code: roleCode,
          labelKey: `core.serviceAccounts.${input.name}`,
          privileged: false,
          permissions,
        },
      });
      const assignment = await tx.userRoleAssignment.create({
        data: {
          userId: user.id,
          roleCode,
          validFrom: now,
          requestedBy: ctx.actor.id,
          approvedBy: ctx.actor.id,
        },
      });
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: userRef(user.id),
        after: {
          isServiceAccount: true,
          name: input.name,
          clientId: input.clientId,
          issuer: input.issuer,
          status: 'active',
          permissions,
        },
        reason,
        metadata: { roleCode, assignmentId: assignment.id },
      });
      await this.deps.events.publish(tctx, coreUserProvisioned, {
        userId: user.id as UUID,
        isServiceAccount: true,
      });
      return user.id;
    });
    return this.viewOf(await this.load(db, id));
  }

  /** Remplace les permissions techniques (audité, avec motif). */
  async setPermissions(
    ctx: RequestContext,
    id: string,
    permissions: readonly string[],
    reasonInput: string,
  ): Promise<ServiceAccountView> {
    await this.assertManager(ctx, id);
    const reason = this.requireReason(reasonInput);
    const wanted = this.checkPermissions(permissions);
    const { db } = this.deps;
    const before = this.viewOf(await this.load(db, id));
    if (before.status === 'deactivated') {
      throw new BiovigilError('INVALID_STATE', 'errors.users.deactivated');
    }
    const roleCode = `${SERVICE_ROLE_PREFIX}${before.name}`;
    await db.$transaction(async (tx) => {
      await tx.role.update({ where: { code: roleCode }, data: { permissions: wanted } });
      await this.deps.audit.record(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          action: 'update',
          entity: userRef(id),
          before: { permissions: before.permissions },
          after: { permissions: wanted },
          reason,
          metadata: { roleCode },
        },
      );
    });
    return this.viewOf(await this.load(db, id));
  }

  /** Désactive le compte (irréversible) et révoque ses attributions (audité, publié). */
  async deactivate(ctx: RequestContext, id: string, reasonInput: string) {
    await this.assertManager(ctx, id);
    const reason = this.requireReason(reasonInput);
    const { db } = this.deps;
    const user = await this.load(db, id);
    if (user.status === 'deactivated') return this.viewOf(user);
    const now = this.now();
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { status: 'deactivated', deactivatedAt: now },
      });
      await tx.userRoleAssignment.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now, revokedBy: ctx.actor.id, revokeReason: reason },
      });
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      await this.deps.audit.record(tctx, {
        action: 'status_change',
        entity: userRef(id),
        before: { status: user.status },
        after: { status: 'deactivated' },
        reason,
      });
      await this.deps.events.publish(tctx, coreUserDeactivated, {
        userId: id as UUID,
        reason: reason.slice(0, 500),
      });
    });
    return this.viewOf(await this.load(db, id));
  }

  /** Vue d'un compte de service. */
  async get(id: string): Promise<ServiceAccountView> {
    return this.viewOf(await this.load(this.deps.db, id));
  }

  /**
   * Acteur d'un client OIDC authentifié : compte actif, permissions techniques valides (filtrées
   * par le catalogue et par la règle technique : une permission de signature ajoutée en base est
   * ignorée), `onBehalfOf` = utilisateur humain actif. `undefined` si le compte n'est pas utilisable.
   */
  async resolveActor(input: {
    issuer: string;
    clientId: string;
    onBehalfOf?: string;
  }): Promise<Actor | undefined> {
    const user = await this.deps.db.user.findUnique({
      where: { oidcIssuer_oidcSubject: { oidcIssuer: input.issuer, oidcSubject: input.clientId } },
      include: { roleAssignments: { include: { role: true } } },
    });
    const now = this.now();
    if (
      !user ||
      !user.isServiceAccount ||
      user.status !== 'active' ||
      (user.deactivatedAt && user.deactivatedAt <= now) ||
      (user.accessExpiresAt && user.accessExpiresAt <= now)
    ) {
      return undefined;
    }
    const view = this.viewOf(user);
    const permissions = new Set(
      view.permissions.filter(
        (p) => this.deps.catalog.hasPermission(p) && technicalPermissionProblem(p) === undefined,
      ),
    );
    let onBehalfOf: UUID | undefined;
    if (input.onBehalfOf !== undefined) {
      const human = /^[0-9a-f-]{36}$/i.test(input.onBehalfOf)
        ? await this.deps.db.user.findUnique({ where: { id: input.onBehalfOf } })
        : null;
      if (
        !human ||
        human.isServiceAccount ||
        human.status !== 'active' ||
        (human.deactivatedAt && human.deactivatedAt <= now)
      ) {
        throw new BiovigilError('FORBIDDEN', 'errors.service_accounts.on_behalf_of_invalid');
      }
      onBehalfOf = human.id as UUID;
    }
    return {
      kind: 'service',
      id: user.id as UUID,
      ...(onBehalfOf ? { onBehalfOf } : {}),
      // Rôle propre `svc_<nom>` actif : il identifie le module appelant (M6 en déduit le
      // `sourceModule` d'une demande de soumission, INT-02) ; aucune permission n'en découle.
      roles: view.serviceRoles,
      permissions,
    };
  }
}

/** Adresse technique (non routable) d'un compte de service : aucune donnée personnelle. */
export function serviceEmail(name: string): string {
  return `${name.replace(/_/g, '-')}@service-accounts.biovigil.invalid`;
}
