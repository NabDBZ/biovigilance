/**
 * `AuthzService` sur la base (M0 §4, §7.1.3 ; lot M0-13) : décision RBAC à partir des
 * attributions `user_role_assignments` actives et des permissions de la table `roles`, puis
 * politiques ABAC (conditions ◐, séparation des tâches, politiques des modules), qui peuvent
 * seulement restreindre. Refus par défaut.
 *
 * Pour un utilisateur, la base fait foi : les rôles et permissions portés par l'`Actor` (jeton,
 * session) sont ignorés. Un compte de service garde ses permissions techniques nominatives
 * (`actor.permissions`, lot M0-15) et ne signe jamais.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type Actor,
  type AuthorizedUserRow,
  type AuthzResource,
  type AuthzService,
  type IsoInstant,
  type RequestContext,
  type RoleCode,
  type UUID,
} from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { isEndpointCheck, str, type PolicyInput } from './attributes.js';
import { createCorePolicies, roleConditionHolds, type FlagReader } from './core-policies.js';
import { PolicyRegistry } from './policy-registry.js';
import { conditionalRolesOf, isRoleCode, type PermissionCatalogLike } from './role-catalog.js';

/** Attribution effective d'un rôle. */
export interface EffectiveGrant {
  assignmentId?: string;
  roleCode: RoleCode;
  permissions: readonly string[];
  scopeModule?: string;
  scopeProductId?: string;
}

/** Droits effectifs d'un utilisateur à un instant. */
export interface EffectiveAccess {
  userId: string;
  active: boolean;
  grants: EffectiveGrant[];
}

/** Options du service. */
export interface PrismaAuthzServiceOptions {
  db: PrismaClient;
  catalog: PermissionCatalogLike;
  /** Politiques des modules (manifestes) ; les politiques de M0 y sont ajoutées. */
  policies?: PolicyRegistry;
  /** Flags `sod.*` (défaut : valeurs prudentes, tout activé). */
  flags?: FlagReader;
  now?: () => Date;
}

/** Autorisation RBAC (base) + ABAC. */
export class PrismaAuthzService implements AuthzService {
  readonly policies: PolicyRegistry;
  private readonly db: PrismaClient;
  private readonly catalog: PermissionCatalogLike;
  private readonly now: () => Date;

  constructor(options: PrismaAuthzServiceOptions) {
    this.db = options.db;
    this.catalog = options.catalog;
    this.now = options.now ?? (() => new Date());
    this.policies = options.policies ?? new PolicyRegistry();
    for (const p of createCorePolicies(options.flags)) this.policies.registerCrossCutting(p);
  }

  /** Droits effectifs d'un utilisateur humain (compte actif, attributions valides). */
  async effectiveAccess(userId: string, at: Date = this.now()): Promise<EffectiveAccess> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        deactivatedAt: true,
        accessExpiresAt: true,
        isServiceAccount: true,
      },
    });
    const active =
      !!user &&
      !user.isServiceAccount &&
      user.status === 'active' &&
      (!user.deactivatedAt || user.deactivatedAt > at) &&
      (!user.accessExpiresAt || user.accessExpiresAt > at);
    if (!user || !active) return { userId, active: false, grants: [] };
    const rows = await this.db.userRoleAssignment.findMany({
      where: {
        userId,
        revokedAt: null,
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      include: { role: true },
      orderBy: { createdAt: 'asc' },
    });
    const grants: EffectiveGrant[] = [];
    for (const r of rows) {
      if (!isRoleCode(r.roleCode)) continue;
      if (r.role.privileged && !r.approvedBy) continue;
      // Inspecteur : compte nominatif à durée limitée seulement (M0 §4.1).
      if (r.roleCode === 'read_only_auditor' && !user.accessExpiresAt) continue;
      grants.push({
        assignmentId: r.id,
        roleCode: r.roleCode,
        permissions: r.role.permissions,
        ...(r.scopeModule ? { scopeModule: r.scopeModule } : {}),
        ...(r.scopeProductId ? { scopeProductId: r.scopeProductId } : {}),
      });
    }
    // `employee` : rôle de base automatique de tout compte humain actif (INT-13).
    if (!grants.some((g) => g.roleCode === 'employee')) {
      const employee = await this.db.role.findUnique({ where: { code: 'employee' } });
      grants.push({ roleCode: 'employee', permissions: employee?.permissions ?? [] });
    }
    return { userId, active: true, grants };
  }

  /**
   * Acteur d'un utilisateur à partir de la base (rôles et permissions RBAC, sans les conditions
   * ABAC) ; `undefined` si le compte n'est pas actif. Sert à la session et à `/me`.
   */
  async resolveActor(userId: string, extra: Partial<Actor> = {}): Promise<Actor | undefined> {
    const access = await this.effectiveAccess(userId);
    if (!access.active) return undefined;
    const roles = [...new Set(access.grants.map((g) => g.roleCode))];
    const permissions = new Set(
      access.grants.flatMap((g) => g.permissions).filter((p) => this.catalog.hasPermission(p)),
    );
    return { ...extra, kind: 'user', id: userId as UUID, roles, permissions };
  }

  async can(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<boolean> {
    const actor = ctx?.actor;
    if (!actor || !this.catalog.hasPermission(permission)) return false;
    const input: Omit<PolicyInput, 'actor'> = {
      ...(resource?.entity ? { entity: resource.entity } : {}),
      ...(resource?.attributes ? { attributes: resource.attributes } : {}),
    };
    if (actor.kind === 'service') {
      if (!actor.permissions.has(permission)) return false;
      return this.policies.evaluate(permission, { ...input, actor });
    }
    if (actor.kind !== 'user') return false;
    const access = await this.effectiveAccess(actor.id);
    if (!access.active) return false;
    const roles = [...new Set(access.grants.map((g) => g.roleCode))];
    const dbActor: Actor = { ...actor, roles, permissions: new Set(actor.permissions) };
    const full: PolicyInput = { ...input, actor: dbActor };
    const conditional = conditionalRolesOf(permission);
    const granted = access.grants.some(
      (g) =>
        g.permissions.includes(permission) &&
        scopeAllows(g, full) &&
        (!conditional.includes(g.roleCode) || roleConditionHolds(permission, g.roleCode, full)),
    );
    if (!granted) return false;
    return this.policies.evaluate(permission, full);
  }

  async assert(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<void> {
    if (!(await this.can(ctx, permission, resource))) {
      throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
    }
  }

  /** Utilisateurs autorisés à une date (REQ-M0-012) : comptes actifs et rôles valides à `asOf`. */
  async listAuthorizedUsers(asOf?: IsoInstant): Promise<AuthorizedUserRow[]> {
    const at = asOf ? new Date(asOf) : this.now();
    const users = await this.db.user.findMany({
      where: {
        createdAt: { lte: at },
        OR: [{ deactivatedAt: null }, { deactivatedAt: { gt: at } }],
        AND: [{ OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: at } }] }],
      },
      include: {
        roleAssignments: {
          where: {
            validFrom: { lte: at },
            AND: [
              { OR: [{ validTo: null }, { validTo: { gt: at } }] },
              { OR: [{ revokedAt: null }, { revokedAt: { gt: at } }] },
            ],
          },
          include: { role: true },
          orderBy: { validFrom: 'asc' },
        },
      },
      orderBy: { email: 'asc' },
    });
    return (
      users
        // Statut connu seulement à présent : un compte suspendu est exclu (prudent) ; un compte
        // désactivé après `asOf` y figure.
        .filter(
          (u) =>
            u.status === 'active' ||
            (u.status === 'deactivated' && !!u.deactivatedAt && u.deactivatedAt > at),
        )
        .map((u) => ({
          userId: u.id as UUID,
          displayName: u.displayName,
          email: u.email,
          status: u.status,
          ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt.toISOString() } : {}),
          roles: u.roleAssignments
            .filter((a) => !a.role.privileged || a.approvedBy)
            .map((a) => ({
              code: a.roleCode,
              validFrom: a.validFrom.toISOString(),
              ...(a.validTo ? { validTo: a.validTo.toISOString() } : {}),
              ...(a.approvedBy ? { approvedBy: a.approvedBy as UUID } : {}),
            })),
        }))
    );
  }
}

/** Portée d'une attribution (module, produit) : refus si la ressource ne la satisfait pas. */
function scopeAllows(grant: EffectiveGrant, input: PolicyInput): boolean {
  if (!grant.scopeModule && !grant.scopeProductId) return true;
  if (isEndpointCheck(input)) return true;
  if (grant.scopeModule) {
    const module = input.entity?.module ?? str(input, 'module');
    if (module !== grant.scopeModule) return false;
  }
  if (grant.scopeProductId && str(input, 'productId') !== grant.scopeProductId) return false;
  return true;
}
