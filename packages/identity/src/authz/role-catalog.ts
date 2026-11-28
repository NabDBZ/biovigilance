/**
 * Catalogue des rôles RBAC et de leurs permissions (M0 §4.1, 04 §5.1) : les 11 rôles des contrats
 * reçoivent les permissions de M0 (`CORE_PERMISSIONS`) et celles des manifestes de modules
 * (`PermissionDef.defaultRoles`). La table `roles` (Prisma, `packages/db`) est la source de vérité
 * à l'exécution ; {@link syncRoleCatalog} l'aligne sur ce catalogue et rapporte chaque écart.
 *
 * @packageDocumentation
 */
import {
  CORE_PERMISSIONS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
  type CorePermissionDef,
  type PermissionDef,
  type RoleCode,
} from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';

/** Catalogue des permissions déclarées (M0 + manifestes). */
export interface PermissionCatalogLike {
  hasPermission(code: string): boolean;
  /** Définitions des permissions déclarées. */
  permissionDefinitions(): Iterable<PermissionDef>;
}

/** Catalogue construit à partir des permissions de M0 et de définitions supplémentaires. */
export class PermissionCatalog implements PermissionCatalogLike {
  private readonly defs = new Map<string, PermissionDef>();

  constructor(extra: Iterable<PermissionDef> = []) {
    for (const p of CORE_PERMISSIONS) this.defs.set(p.code, p);
    for (const p of extra) {
      if (this.defs.has(p.code)) throw new Error(`permission déclarée deux fois : ${p.code}`);
      this.defs.set(p.code, p);
    }
  }

  hasPermission(code: string): boolean {
    return this.defs.has(code);
  }

  permissionDefinitions(): Iterable<PermissionDef> {
    return this.defs.values();
  }
}

/** Vrai si le code est l'un des 11 rôles RBAC. */
export function isRoleCode(code: string): code is RoleCode {
  return (ROLE_CODES as readonly string[]).includes(code);
}

/** Vrai si le rôle est privilégié (seconde approbation, 04 §5.1). */
export function isPrivilegedRole(code: string): boolean {
  return ROLE_DEFINITIONS.some((r) => r.code === code && r.privileged);
}

/** Rôles d'une permission de M0 soumis à une condition ABAC (◐ de la matrice §4.2). */
export function conditionalRolesOf(permission: string): readonly RoleCode[] {
  const def = CORE_PERMISSIONS.find((p) => p.code === permission) as CorePermissionDef | undefined;
  return def?.conditionalRoles ?? [];
}

/** Permissions de chaque rôle (codes triés). */
export function rolePermissionMatrix(catalog: PermissionCatalogLike): Map<RoleCode, string[]> {
  const out = new Map<RoleCode, Set<string>>(ROLE_CODES.map((r) => [r, new Set<string>()]));
  for (const p of catalog.permissionDefinitions()) {
    for (const r of p.defaultRoles) {
      if (isRoleCode(r)) out.get(r)?.add(p.code);
    }
  }
  return new Map([...out].map(([r, s]) => [r, [...s].sort()]));
}

/** Écart entre la table `roles` et le catalogue. */
export interface RoleCatalogChange {
  roleCode: RoleCode;
  kind: 'created' | 'updated';
  added: string[];
  removed: string[];
  privilegedBefore?: boolean;
  privilegedAfter: boolean;
}

/** Options de {@link syncRoleCatalog}. */
export interface SyncRoleCatalogOptions {
  /** Calcule les écarts sans écrire. */
  dryRun?: boolean;
  /**
   * Appelé dans la transaction pour chaque écart, avant l'écriture (ex. `audit.record` de type
   * `config_change`, REQ-M0-011). Une erreur annule toute la synchronisation.
   */
  onChange?: (tx: unknown, change: RoleCatalogChange) => Promise<void>;
}

/**
 * Aligne la table `roles` sur le catalogue (permissions et caractère privilégié). Les rôles
 * inconnus du catalogue ne sont ni modifiés ni supprimés (références d'historique) ; l'autorisation
 * les ignore. Renvoie les écarts.
 */
export async function syncRoleCatalog(
  db: PrismaClient,
  catalog: PermissionCatalogLike,
  options: SyncRoleCatalogOptions = {},
): Promise<RoleCatalogChange[]> {
  const matrix = rolePermissionMatrix(catalog);
  return db.$transaction(async (tx) => {
    const existing = new Map((await tx.role.findMany()).map((r) => [r.code, r]));
    const changes: RoleCatalogChange[] = [];
    for (const def of ROLE_DEFINITIONS) {
      const wanted = matrix.get(def.code) ?? [];
      const row = existing.get(def.code);
      const before = new Set(row?.permissions ?? []);
      const added = wanted.filter((p) => !before.has(p));
      const removed = [...before].filter((p) => !wanted.includes(p)).sort();
      if (row && added.length === 0 && removed.length === 0 && row.privileged === def.privileged) {
        continue;
      }
      const change: RoleCatalogChange = {
        roleCode: def.code,
        kind: row ? 'updated' : 'created',
        added,
        removed,
        ...(row ? { privilegedBefore: row.privileged } : {}),
        privilegedAfter: def.privileged,
      };
      changes.push(change);
      if (options.dryRun) continue;
      if (options.onChange) await options.onChange(tx, change);
      await tx.role.upsert({
        where: { code: def.code },
        create: {
          code: def.code,
          labelKey: `core.roles.${def.code}`,
          privileged: def.privileged,
          permissions: wanted,
        },
        update: { privileged: def.privileged, permissions: wanted },
      });
    }
    return changes;
  });
}
