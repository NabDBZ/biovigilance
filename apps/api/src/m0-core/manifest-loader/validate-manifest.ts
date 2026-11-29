/**
 * Validation d'un manifeste de module au démarrage de l'API : lint des registres publié par
 * `@biovigil/contracts` 0.3.0 (`lintManifest`, `lintManifests`, les mêmes que la CI ; demande
 * `2026-11-28-m0-lint-manifeste`), plus : plage de version des contrats, préfixe des
 * permissions, module des types d'entités, schémas Zod des déclarations sérialisables.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  criticalFieldDefSchema,
  entityTypeSchema,
  eventSubscriptionDefSchema,
  lintManifest,
  manifestHeaderSchema,
  permissionDefSchema,
  permissionPrefixFor,
  retentionClassDefSchema,
  type BiovigilModuleManifest,
} from '@biovigil/contracts';
import { satisfiesRange } from './semver.js';

/** Contrôles d'un manifeste ; liste vide = conforme. Les messages ne contiennent que des codes. */
/**
 * Permission d'un manifeste : forme du socle, plus les rôles soumis à une condition ABAC (◐)
 * déclarés par les modules (`conditionalRoles`, M1, M2, M7).
 */
const manifestPermissionSchema = permissionDefSchema.extend({
  conditionalRoles: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).optional(),
});

export function validateManifest(
  manifest: BiovigilModuleManifest,
  contractsVersion: string,
): string[] {
  const errors: string[] = [];
  const header = manifestHeaderSchema.safeParse({
    module: manifest.module,
    contractsVersion: manifest.contractsVersion,
  });
  if (!header.success) return ['[MANIFEST_HEADER] module ou contractsVersion invalide'];
  const m = manifest.module;
  if (!satisfiesRange(contractsVersion, manifest.contractsVersion)) {
    errors.push(
      `[MANIFEST_CONTRACTS_VERSION] ${m} : attend ${manifest.contractsVersion}, contrats installés ${contractsVersion}`,
    );
  }

  // Permissions : schéma et préfixe du module.
  const prefix = `${permissionPrefixFor(m)}.`;
  const seenPerms = new Set<string>();
  for (const p of manifest.permissions) {
    if (!manifestPermissionSchema.safeParse(p).success) {
      errors.push(`[PERMISSION_FORMAT] ${m} : ${String(p.code)}`);
    } else if (!p.code.startsWith(prefix)) {
      errors.push(`[PERMISSION_PREFIX] ${m} : ${p.code} doit commencer par ${prefix}`);
    }
    if (seenPerms.has(p.code)) errors.push(`[PERMISSION_DUPLICATE] ${m} : ${p.code}`);
    seenPerms.add(p.code);
  }

  // Types d'entités.
  const seenTypes = new Set<string>();
  for (const t of manifest.entityTypes) {
    if (t.module !== m) errors.push(`[ENTITY_MODULE] ${m} : ${t.type} déclaré pour ${t.module}`);
    if (!entityTypeSchema.safeParse(t.type).success)
      errors.push(`[ENTITY_FORMAT] ${m} : ${t.type}`);
    if (seenTypes.has(t.type)) errors.push(`[ENTITY_DUPLICATE] ${m} : ${t.type}`);
    seenTypes.add(t.type);
  }
  for (const c of manifest.criticalFields ?? []) {
    if (!criticalFieldDefSchema.safeParse(c).success)
      errors.push(`[CRITICAL_FIELD] ${m} : ${c.entityType}`);
  }
  for (const r of manifest.retentionClasses ?? []) {
    if (!retentionClassDefSchema.safeParse(r).success)
      errors.push(`[RETENTION_CLASS] ${m} : ${r.code}`);
  }

  // Format des abonnements (le lint vérifie ensuite le registre 04 §3.3).
  for (const sub of manifest.subscriptions ?? []) {
    if (!eventSubscriptionDefSchema.safeParse(sub).success) {
      errors.push(`[SUBSCRIPTION_FORMAT] ${m} : ${sub.consumer}`);
    }
  }

  // Lint des registres (`@biovigil/contracts` 0.3.0, le même que la CI) : événements (préfixe,
  // inscription, émetteur, charge utile), règles d'échéance (04 §2), abonnements (« déclaration
  // des deux côtés », 04 §3.2 règle 3) et flags (INT-15).
  errors.push(...lintManifest(manifest));

  // Politiques ABAC : seulement sur des permissions du module ou du catalogue.
  for (const policy of manifest.policies ?? []) {
    if (!seenPerms.has(policy.permission) && !policy.permission.startsWith('core.')) {
      errors.push(`[POLICY_PERMISSION] ${m} : ${policy.permission}`);
    }
  }
  return errors;
}

/** Contrôles croisés : un manifeste par module, émetteur unique par événement. */
export function validateManifests(
  manifests: readonly BiovigilModuleManifest[],
  contractsVersion: string,
): string[] {
  const errors: string[] = [];
  const modules = new Set<string>();
  const publishers = new Map<string, string>();
  for (const man of manifests) {
    if (modules.has(man.module)) errors.push(`[MANIFEST_DUPLICATE] ${man.module}`);
    modules.add(man.module);
    errors.push(...validateManifest(man, contractsVersion));
    for (const e of man.events) {
      const other = publishers.get(e.name);
      if (other && other !== man.module) errors.push(`[EVENT_MULTI_EMITTER] ${e.name}`);
      publishers.set(e.name, man.module);
    }
  }
  return errors;
}
