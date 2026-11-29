/**
 * Désignations réglementaires (`PersonRegulatoryRole` : `rp`, `qp`, `aqp`, `pv_head`,
 * `pv_head_alternate`, `qa_head`, `privacy_officer`, `qhp`). Ce ne sont pas des rôles RBAC : les
 * politiques ABAC les exigent pour certaines signatures (ex. signature PSQ de M2/M3 : `qhp`, avec
 * repli sur des rôles paramétrés tant qu'aucune désignation n'existe ; 01 §6, 04 §5.1).
 *
 * @packageDocumentation
 */
import { REGULATORY_ROLES, type PolicyDef, type RegulatoryRole } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { isEndpointCheck, str } from './attributes.js';

/** Résolution des désignations d'un utilisateur. */
export interface DesignationResolver {
  /** Désignations actives de l'utilisateur à l'instant donné (filtrées par installation RSD si fournie). */
  designationsOf(userId: string, at: Date, siteRef?: string): Promise<Set<RegulatoryRole>>;
  /** Nombre de désignations actives d'un type (toutes personnes). */
  countActive(role: RegulatoryRole, at: Date): Promise<number>;
}

/** Date locale (UTC à minuit) de l'instant, pour comparer aux colonnes `@db.Date`. */
function dateOnly(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

/** Désignations lues dans `person_regulatory_roles` (Prisma). */
export class PrismaDesignationResolver implements DesignationResolver {
  constructor(private readonly db: PrismaClient) {}

  async designationsOf(userId: string, at: Date, siteRef?: string): Promise<Set<RegulatoryRole>> {
    const day = dateOnly(at);
    const rows = await this.db.personRegulatoryRole.findMany({
      where: {
        person: { userId, deletedAt: null },
        validFrom: { lte: day },
        OR: [{ validTo: null }, { validTo: { gte: day } }],
        ...(siteRef ? { AND: [{ OR: [{ siteRef: null }, { siteRef }] }] } : {}),
      },
      select: { role: true },
    });
    return new Set(rows.map((r) => r.role as RegulatoryRole));
  }

  async countActive(role: RegulatoryRole, at: Date): Promise<number> {
    const day = dateOnly(at);
    return this.db.personRegulatoryRole.count({
      where: {
        role,
        person: { deletedAt: null },
        validFrom: { lte: day },
        OR: [{ validTo: null }, { validTo: { gte: day } }],
      },
    });
  }
}

/** Options de {@link designationPolicy}. */
export interface DesignationPolicyOptions {
  /** Permission restreinte (ex. `m2.psur.sign_qhp`). */
  permission: string;
  /** Désignations acceptées (au moins une). */
  designations: readonly RegulatoryRole[];
  /**
   * Repli : rôles RBAC acceptés **tant qu'aucune** désignation acceptée n'existe dans
   * l'organisation (ex. `m2.qhpRoles`). Sans repli, l'absence de désignation refuse.
   */
  fallbackRoles?: () => Promise<readonly string[]> | readonly string[];
  /** Horloge (UTC). */
  now?: () => Date;
  descriptionKey?: string;
}

/**
 * Politique ABAC qui exige une désignation réglementaire active de l'acteur (l'attribut `siteRef`
 * de la ressource limite à une installation RSD). Seulement restrictive.
 */
export function designationPolicy(
  resolver: DesignationResolver,
  options: DesignationPolicyOptions,
): PolicyDef {
  for (const d of options.designations) {
    if (!(REGULATORY_ROLES as readonly string[]).includes(d)) {
      throw new Error(`désignation inconnue : ${d}`);
    }
  }
  const now = options.now ?? (() => new Date());
  return {
    permission: options.permission,
    descriptionKey: options.descriptionKey ?? 'policies.core.designation_required',
    async evaluate(input) {
      if (isEndpointCheck(input)) return true;
      if (input.actor.kind !== 'user') return false;
      const at = now();
      const held = await resolver.designationsOf(input.actor.id, at, str(input, 'siteRef'));
      if (options.designations.some((d) => held.has(d))) return true;
      if (!options.fallbackRoles) return false;
      for (const d of options.designations) {
        if ((await resolver.countActive(d, at)) > 0) return false;
      }
      const roles = await options.fallbackRoles();
      return input.actor.roles.some((r) => roles.includes(r));
    },
  };
}
