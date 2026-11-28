/**
 * Registre des manifestes chargés au démarrage (M0 §7.1.2) : valide chaque manifeste (refus de
 * démarrer si un manifeste n'est pas conforme) et expose le catalogue des permissions
 * (`CORE_PERMISSIONS` + manifestes), les types d'entités et les politiques ABAC.
 *
 * @packageDocumentation
 */
import {
  CORE_PERMISSIONS,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type ModuleCode,
  type PermissionDef,
  type PolicyDef,
} from '@biovigil/contracts';
import { CONTRACTS_VERSION } from '../context/app-info.js';
import { validateManifests } from './validate-manifest.js';

/** Manifeste non conforme : l'API refuse de démarrer. */
export class ManifestValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(`manifeste(s) non conforme(s) : ${problems.join(' ; ')}`);
    this.name = 'ManifestValidationError';
  }
}

/** Registre des manifestes de modules. */
export class ManifestRegistry {
  private readonly manifests = new Map<ModuleCode, BiovigilModuleManifest>();
  private readonly permissions = new Map<string, PermissionDef>();
  private readonly policies = new Map<string, PolicyDef[]>();
  private readonly entityTypes = new Map<string, EntityTypeDef>();

  constructor(
    manifests: readonly BiovigilModuleManifest[] = [],
    readonly contractsVersion: string = CONTRACTS_VERSION,
  ) {
    const problems = validateManifests(manifests, contractsVersion);
    if (problems.length > 0) throw new ManifestValidationError(problems);
    for (const p of CORE_PERMISSIONS) this.permissions.set(p.code, p);
    for (const man of manifests) {
      this.manifests.set(man.module, man);
      for (const p of man.permissions) this.permissions.set(p.code, p);
      for (const t of man.entityTypes) this.entityTypes.set(`${t.module}:${t.type}`, t);
      for (const policy of man.policies ?? []) {
        const list = this.policies.get(policy.permission) ?? [];
        list.push(policy);
        this.policies.set(policy.permission, list);
      }
    }
  }

  /** Modules enregistrés. */
  modules(): ModuleCode[] {
    return [...this.manifests.keys()];
  }

  /** Manifeste d'un module. */
  manifest(module: ModuleCode): BiovigilModuleManifest | undefined {
    return this.manifests.get(module);
  }

  /** Vrai si la permission est déclarée (M0 ou manifeste). */
  hasPermission(code: string): boolean {
    return this.permissions.has(code);
  }

  /** Définitions des permissions déclarées (catalogue des rôles, lot M0-13). */
  permissionDefinitions(): Iterable<PermissionDef> {
    return this.permissions.values();
  }

  /** Manifestes enregistrés. */
  all(): BiovigilModuleManifest[] {
    return [...this.manifests.values()];
  }

  /** Permissions accordées par défaut à des rôles. */
  permissionsForRoles(roles: Iterable<string>): Set<string> {
    const wanted = new Set(roles);
    const out = new Set<string>();
    for (const p of this.permissions.values()) {
      if (p.defaultRoles.some((r) => wanted.has(r))) out.add(p.code);
    }
    return out;
  }

  /** Politiques ABAC d'une permission. */
  policiesFor(permission: string): readonly PolicyDef[] {
    return this.policies.get(permission) ?? [];
  }

  /** Type d'entité déclaré. */
  entityType(module: ModuleCode, type: string): EntityTypeDef | undefined {
    return this.entityTypes.get(`${module}:${type}`);
  }
}
