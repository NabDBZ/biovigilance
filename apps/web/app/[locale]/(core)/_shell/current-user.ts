import type { MessageKey } from '@biovigil/i18n';
import { permissionsForRoles, type Role } from './roles';

export interface ShellUser {
  id: string;
  /** Nom affiché ; pour la session factice, une clé i18n (aucun texte en dur). */
  displayNameKey: MessageKey;
  roles: readonly Role[];
  permissions: ReadonlySet<string>;
}

/**
 * Session FACTICE de développement : remplacée par la session OIDC Entra ID (`GET /api/v1/m0/me`)
 * au lot M0-11. Aucune donnée personnelle ; aucun accès réel n'en découle (l'API contrôle tout).
 */
const DEMO_ROLES: readonly Role[] = ['pv_head'];

export function getCurrentUser(): ShellUser {
  return {
    id: 'demo-user',
    displayNameKey: 'core.userMenu.demoUser',
    roles: DEMO_ROLES,
    permissions: permissionsForRoles(DEMO_ROLES),
  };
}
