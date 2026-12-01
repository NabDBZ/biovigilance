/**
 * Simulacre de `AuthzService` (M0 §4, §7.1.3) : décision RBAC (permissions de l'acteur, issues de
 * ses rôles) puis ABAC (politiques enregistrées, qui peuvent seulement **restreindre**) ; refus
 * par défaut, y compris pour une permission inconnue du catalogue.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type AuthorizedUserRow,
  type AuthzResource,
  type AuthzService,
  type IsoInstant,
  type PolicyDef,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import type { PermissionCatalog } from './catalog.js';

/** Utilisateur de l'annuaire synthétique. */
export interface SyntheticUser {
  userId: UUID;
  displayName: string;
  email: string;
  status: 'pending_activation' | 'active' | 'suspended' | 'deactivated';
  roles: { code: string; validFrom: IsoInstant; validTo?: IsoInstant; approvedBy?: UUID }[];
  lastLoginAt?: IsoInstant;
}

/** Simulacre de l'autorisation. */
export class InMemoryAuthzService implements AuthzService {
  private readonly policies = new Map<string, PolicyDef[]>();
  private readonly users = new Map<UUID, SyntheticUser>();

  constructor(
    readonly catalog: PermissionCatalog,
    private readonly clock: FakeClock,
  ) {}

  /** Enregistre une politique ABAC (`PolicyRegistry.register`). */
  registerPolicy(policy: PolicyDef): void {
    if (!this.catalog.has(policy.permission)) {
      throw new Error(`politique sur une permission inconnue : ${policy.permission}`);
    }
    const list = this.policies.get(policy.permission) ?? [];
    list.push(policy);
    this.policies.set(policy.permission, list);
  }

  async can(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<boolean> {
    const actor = ctx?.actor;
    if (!actor || !this.catalog.has(permission) || !actor.permissions.has(permission)) return false;
    for (const policy of this.policies.get(permission) ?? []) {
      try {
        const ok = await policy.evaluate({
          actor,
          ...(resource?.entity ? { entity: resource.entity } : {}),
          ...(resource?.attributes ? { attributes: resource.attributes } : {}),
        });
        if (ok !== true) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async assert(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<void> {
    if (!(await this.can(ctx, permission, resource))) {
      throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
    }
  }

  async listAuthorizedUsers(asOf?: IsoInstant): Promise<AuthorizedUserRow[]> {
    const at = asOf ?? this.clock.nowIso();
    const rows: AuthorizedUserRow[] = [];
    for (const u of this.users.values()) {
      if (u.status !== 'active') continue;
      const roles = u.roles.filter(
        (r) => r.validFrom <= at && (r.validTo === undefined || at < r.validTo),
      );
      if (roles.length === 0) continue;
      rows.push({
        userId: u.userId,
        displayName: u.displayName,
        email: u.email,
        roles,
        status: u.status,
        ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt } : {}),
      });
    }
    return rows.sort((a, b) => a.userId.localeCompare(b.userId));
  }

  // ───────── Outils réservés aux tests (hors contrat) ─────────

  /** Ajoute ou remplace un utilisateur de l'annuaire synthétique. */
  registerUser(user: SyntheticUser): void {
    this.users.set(user.userId, user);
  }

  /** Utilisateur de l'annuaire synthétique. */
  user(id: UUID): SyntheticUser | undefined {
    return this.users.get(id);
  }
}
