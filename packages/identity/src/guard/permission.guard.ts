/**
 * `PermissionGuard` (M0 §7.1.3) : lit l'accès déclaré (`@RequirePermission`, `@RequireAccess`),
 * exige une identité (401) puis la permission (`AuthzService.can` avec `ENDPOINT_CHECK`, 403). Refus par défaut si
 * l'endpoint ne déclare aucun accès.
 *
 * @packageDocumentation
 */
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BiovigilError, CORE_SERVICE_TOKENS, type AuthzService } from '@biovigil/contracts';
import { ENDPOINT_CHECK } from '../authz/attributes.js';
import { authenticationRequired, readRequestContext } from './request-context.js';
import { ROUTE_ACCESS_METADATA, isSpecialAccess } from './require-permission.decorator.js';

/** Jeton d'injection de l'`AuthzService` (`CORE_SERVICE_TOKENS.authz`, contrats 0.3.0). */
export const AUTHZ_SERVICE_TOKEN = CORE_SERVICE_TOKENS.authz;

/** Garde des permissions. */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AUTHZ_SERVICE_TOKEN) private readonly authz: AuthzService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<string | undefined>(ROUTE_ACCESS_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (access === undefined) {
      // Refus par défaut : tout endpoint déclare son accès.
      throw new BiovigilError('FORBIDDEN', 'errors.access.undeclared');
    }
    if (access === 'public' || access === 'internal') return true;
    const request: unknown = context.switchToHttp().getRequest();
    const http = readRequestContext(request);
    const actor = http?.actor;
    if (!http || !actor) throw authenticationRequired();
    if (isSpecialAccess(access)) {
      if (access === 'session' && actor.kind === 'user') return true;
      if (access === 'service_account' && actor.kind === 'service') return true;
      throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { access });
    }
    const ctx = { actor, locale: http.locale, correlationId: http.correlationId };
    // Contrôle d'endpoint : la ressource n'est pas encore connue ; le service la contrôle ensuite
    // avec `authz.assert(ctx, permission, ressource)` (conditions ◐, séparation des tâches).
    if (!(await this.authz.can(ctx, access, ENDPOINT_CHECK))) {
      throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission: access });
    }
    return true;
  }
}
