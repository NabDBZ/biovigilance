/**
 * Gardes de l'API : `PermissionGuard` et décorateurs (`@biovigil/identity/guard`), et
 * l'autorisation provisoire de la coquille.
 */
export {
  PermissionGuard,
  Public,
  RequireAccess,
  RequirePermission,
  toServiceContext,
} from '@biovigil/identity/guard';
export * from './rbac-authz.service.js';
