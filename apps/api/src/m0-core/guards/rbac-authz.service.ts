/**
 * `AuthzService` provisoire de la coquille (en attendant le lot M0-13 : assignations de rôles en
 * base, double approbation, séparation des tâches). Décision : permission déclarée (M0 ou
 * manifeste), portée par l'acteur (calculée à l'authentification), puis politiques ABAC des
 * manifestes, qui peuvent seulement restreindre. Refus par défaut.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type AuthorizedUserRow,
  type AuthzResource,
  type AuthzService,
  type RequestContext,
} from '@biovigil/contracts';
import type { ManifestRegistry } from '../manifest-loader/manifest-registry.js';

/** Autorisation RBAC + ABAC provisoire. */
export class RbacAuthzService implements AuthzService {
  constructor(private readonly registry: ManifestRegistry) {}

  async can(ctx: RequestContext, permission: string, resource?: AuthzResource): Promise<boolean> {
    const actor = ctx?.actor;
    if (!actor || !this.registry.hasPermission(permission)) return false;
    if (!actor.permissions.has(permission)) return false;
    for (const policy of this.registry.policiesFor(permission)) {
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

  /** Aucune assignation persistée avant le lot M0-13. */
  async listAuthorizedUsers(): Promise<AuthorizedUserRow[]> {
    return [];
  }
}
