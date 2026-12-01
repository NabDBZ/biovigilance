/**
 * Catalogue des permissions (rôle → permissions) : permissions de M0 (`CORE_PERMISSIONS`, M0 §4.2)
 * et permissions déclarées dans les manifestes des modules (`PermissionDef.defaultRoles`).
 *
 * @packageDocumentation
 */
import {
  CORE_PERMISSIONS,
  permissionCodeSchema,
  permissionPrefixFor,
  type ModuleCode,
  type PermissionDef,
} from '@biovigil/contracts';

/** Catalogue mutable des permissions connues. */
export class PermissionCatalog {
  private readonly defs = new Map<string, PermissionDef>();

  constructor(initial: readonly PermissionDef[] = CORE_PERMISSIONS) {
    for (const def of initial) this.defs.set(def.code, def);
  }

  /** Enregistre les permissions d'un module ; refuse un code hors du préfixe du module. */
  register(module: ModuleCode, defs: readonly PermissionDef[]): void {
    const prefix = `${permissionPrefixFor(module)}.`;
    for (const def of defs) {
      permissionCodeSchema.parse(def.code);
      if (!def.code.startsWith(prefix)) {
        throw new Error(`permission ${def.code} hors du préfixe ${prefix} du module ${module}`);
      }
      if (this.defs.has(def.code) && this.defs.get(def.code) !== def) {
        throw new Error(`permission ${def.code} déjà déclarée`);
      }
      this.defs.set(def.code, def);
    }
  }

  /** Vrai si la permission est déclarée. */
  has(code: string): boolean {
    return this.defs.has(code);
  }

  /** Permissions accordées par défaut à un ensemble de rôles. */
  permissionsForRoles(roles: Iterable<string>): Set<string> {
    const wanted = new Set(roles);
    const out = new Set<string>();
    for (const def of this.defs.values()) {
      if (def.defaultRoles.some((r) => wanted.has(r))) out.add(def.code);
    }
    return out;
  }

  /** Toutes les permissions déclarées. */
  list(): PermissionDef[] {
    return [...this.defs.values()];
  }
}
