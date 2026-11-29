/**
 * `PolicyRegistry` (M0 §4.1) : politiques ABAC enregistrées par les modules (manifestes) et par M0.
 * Une politique peut seulement **restreindre** une permission RBAC : elle est évaluée après la
 * décision RBAC, et toute réponse autre que `true` (ou une exception) refuse.
 *
 * @packageDocumentation
 */
import type { BiovigilModuleManifest, PolicyDef } from '@biovigil/contracts';
import type { PolicyInput } from './attributes.js';

/** Politique transversale de M0 (toutes permissions), ex. séparation des tâches. */
export interface CrossCuttingPolicy {
  /** Clé i18n de la description. */
  descriptionKey: string;
  /** Peut seulement restreindre : `false` refuse. */
  evaluate(permission: string, input: PolicyInput): boolean | Promise<boolean>;
}

/** Registre des politiques ABAC. */
export class PolicyRegistry {
  private readonly byPermission = new Map<string, PolicyDef[]>();
  private readonly crossCutting: CrossCuttingPolicy[] = [];

  /** Registre avec les politiques déclarées par des manifestes. */
  static fromManifests(manifests: readonly BiovigilModuleManifest[]): PolicyRegistry {
    const reg = new PolicyRegistry();
    for (const m of manifests) for (const p of m.policies ?? []) reg.register(p);
    return reg;
  }

  /** Enregistre une politique sur une permission (`PolicyRegistry.register`, M0 §4.1). */
  register(policy: PolicyDef): void {
    const list = this.byPermission.get(policy.permission) ?? [];
    list.push(policy);
    this.byPermission.set(policy.permission, list);
  }

  /** Enregistre une politique transversale (M0 seulement). */
  registerCrossCutting(policy: CrossCuttingPolicy): void {
    this.crossCutting.push(policy);
  }

  /** Politiques propres à une permission. */
  policiesFor(permission: string): readonly PolicyDef[] {
    return this.byPermission.get(permission) ?? [];
  }

  /** Évalue les politiques transversales puis celles de la permission ; `false` au premier refus. */
  async evaluate(permission: string, input: PolicyInput): Promise<boolean> {
    for (const policy of this.crossCutting) {
      if (!(await safe(() => policy.evaluate(permission, input)))) return false;
    }
    for (const policy of this.policiesFor(permission)) {
      const ok = await safe(() =>
        policy.evaluate({
          actor: input.actor,
          ...(input.entity ? { entity: input.entity } : {}),
          ...(input.attributes ? { attributes: input.attributes } : {}),
        }),
      );
      if (!ok) return false;
    }
    return true;
  }
}

/** Une exception dans une politique vaut un refus. */
async function safe(fn: () => boolean | Promise<boolean>): Promise<boolean> {
  try {
    return (await fn()) === true;
  } catch {
    return false;
  }
}
