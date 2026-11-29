/**
 * RBAC et politiques dans l'API (lot M0-13) : autorisation sur la base (`PrismaAuthzService`),
 * politiques ABAC des manifestes et endpoints des attributions de rôles.
 *
 * @packageDocumentation
 */
import type { Provider, Type } from '@nestjs/common';
import type { AuditService, EventBus, SettingsService } from '@biovigil/contracts';
import {
  PolicyRegistry,
  PrismaAuthzService,
  RoleAssignmentService,
  prudentFlags,
  type FlagReader,
} from '@biovigil/identity/authz';
import type { PrismaClient } from '@prisma/client';
import type { ManifestRegistry } from '../manifest-loader/manifest-registry.js';
import { RolesController } from './roles.controller.js';
import { ROLE_ASSIGNMENT_SERVICE } from './tokens.js';

export { RolesController } from './roles.controller.js';
export { ROLE_ASSIGNMENT_SERVICE } from './tokens.js';

/** Services transverses utilisés par les attributions de rôles. */
export interface RolesDependencies {
  db: PrismaClient;
  audit?: AuditService;
  events?: EventBus;
  settings?: SettingsService;
  now?: () => Date;
}

/** Lecture des flags (`SettingsService.flag`, sinon valeurs prudentes). */
export function flagReader(settings?: SettingsService): FlagReader {
  return settings ? (key) => settings.flag(key) : prudentFlags;
}

/** Autorisation sur la base, avec les politiques ABAC des manifestes enregistrés. */
export function createDatabaseAuthz(
  deps: RolesDependencies,
  registry: ManifestRegistry,
): PrismaAuthzService {
  return new PrismaAuthzService({
    db: deps.db,
    catalog: registry,
    policies: PolicyRegistry.fromManifests(registry.all()),
    flags: flagReader(deps.settings),
    ...(deps.now ? { now: deps.now } : {}),
  });
}

/**
 * Contrôleur et fournisseurs des attributions de rôles. Ils ne sont montés que si l'audit et le
 * bus d'événements sont disponibles (aucune écriture sans audit, `CLAUDE.md` §2).
 */
export function rolesComponents(
  deps: RolesDependencies,
  authz: PrismaAuthzService,
): { controllers: Type[]; providers: Provider[] } {
  if (!deps.audit || !deps.events) return { controllers: [], providers: [] };
  const service = new RoleAssignmentService({
    db: deps.db,
    authz,
    audit: deps.audit,
    events: deps.events,
    flags: flagReader(deps.settings),
    ...(deps.now ? { now: deps.now } : {}),
  });
  return {
    controllers: [RolesController],
    providers: [{ provide: ROLE_ASSIGNMENT_SERVICE, useValue: service }],
  };
}
