/**
 * Décorateurs d'accès des endpoints (M0 §7.1.3) : `@RequirePermission('m1.case.submit')`,
 * `@RequireAccess('session' | 'service_account' | 'internal' | 'public')`, `@Public()`.
 * Un endpoint sans déclaration est refusé (refus par défaut).
 *
 * @packageDocumentation
 */
import { SetMetadata } from '@nestjs/common';
import { PERMISSION_CODE_PATTERN, type RouteAccess } from '@biovigil/contracts';

/** Clé de métadonnée de l'accès exigé. */
export const ROUTE_ACCESS_METADATA = 'biovigil:route_access';

/** Accès spéciaux (sans permission nominative). */
export const SPECIAL_ACCESS = ['public', 'session', 'internal', 'service_account'] as const;
/** Accès spécial. */
export type SpecialAccess = (typeof SPECIAL_ACCESS)[number];

/** Vrai si l'accès est un accès spécial. */
export function isSpecialAccess(access: string): access is SpecialAccess {
  return (SPECIAL_ACCESS as readonly string[]).includes(access);
}

/** Vérifie la forme d'un accès : accès spécial ou code de permission. */
export function assertRouteAccess(access: RouteAccess): void {
  if (!isSpecialAccess(access) && !PERMISSION_CODE_PATTERN.test(access)) {
    throw new Error(`accès d'endpoint invalide : ${access}`);
  }
}

/** Déclare l'accès exigé par un endpoint ou un contrôleur (même forme que `ApiRouteDef.access`). */
export function RequireAccess(access: RouteAccess): MethodDecorator & ClassDecorator {
  assertRouteAccess(access);
  return SetMetadata(ROUTE_ACCESS_METADATA, access);
}

/** Exige une permission `<core|m1…m7>.<ressource>.<action>` (RBAC puis ABAC). */
export function RequirePermission(permission: string): MethodDecorator & ClassDecorator {
  if (!PERMISSION_CODE_PATTERN.test(permission)) {
    throw new Error(`permission invalide : ${permission}`);
  }
  return RequireAccess(permission);
}

/** Endpoint public (aucune identité exigée). */
export function Public(): MethodDecorator & ClassDecorator {
  return RequireAccess('public');
}
