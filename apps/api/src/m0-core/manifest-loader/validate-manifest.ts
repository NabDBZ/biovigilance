/**
 * Validation d'un manifeste de module au démarrage de l'API. Reprend les contrôles du lint des
 * contrats (`tools/contracts/src/lint.ts` : `lintManifest`, `lintManifests`) — non importable à
 * l'exécution tant qu'il n'est pas exporté par `@biovigil/contracts` (demande de contrat
 * `2026-11-28-m0-lint-manifeste`) — et y ajoute : plage de version des contrats, préfixe des
 * permissions, module des types d'entités, schémas Zod des déclarations sérialisables.
 *
 * @packageDocumentation
 */
import type { ZodTypeAny } from 'zod';
import {
  EVENT_NAME_PATTERN,
  criticalFieldDefSchema,
  entityTypeSchema,
  eventPrefixesOf,
  eventSubscriptionDefSchema,
  findRegisteredEvent,
  findRegisteredRule,
  inspectEventPayloadSchema,
  manifestHeaderSchema,
  moduleOfEventName,
  permissionDefSchema,
  permissionPrefixFor,
  retentionClassDefSchema,
  ruleCodePrefixFor,
  type BiovigilModuleManifest,
} from '@biovigil/contracts';
import { satisfiesRange } from './semver.js';

/** Contrôles d'un manifeste ; liste vide = conforme. Les messages ne contiennent que des codes. */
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
    if (!permissionDefSchema.safeParse(p).success) {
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

  // Événements (lint des registres : préfixe, inscription, émetteur, charge utile).
  for (const def of manifest.events) {
    if (def.owner !== m)
      errors.push(`[MANIFEST_EVENT_OWNER] ${m} : ${def.name} a pour émetteur ${def.owner}`);
    if (!EVENT_NAME_PATTERN.test(def.name)) errors.push(`[EVENT_FORMAT] ${m} : ${def.name}`);
    const owner = moduleOfEventName(def.name);
    if (owner === undefined) {
      errors.push(`[EVENT_PREFIX_UNKNOWN] ${m} : ${def.name}`);
    } else if (owner !== def.owner) {
      errors.push(
        `[EVENT_PREFIX_OWNER] ${m} : ${def.name} (préfixes de ${def.owner} : ${eventPrefixesOf(def.owner).join(', ') || 'aucun'})`,
      );
    }
    const registered = findRegisteredEvent(def.name);
    if (!registered) errors.push(`[EVENT_UNREGISTERED] ${m} : ${def.name}`);
    else if (registered.emitter !== def.owner) errors.push(`[EVENT_EMITTER] ${m} : ${def.name}`);
    if (!Number.isInteger(def.schemaVersion) || def.schemaVersion < 1) {
      errors.push(`[EVENT_SCHEMA_VERSION] ${m} : ${def.name}`);
    }
    for (const issue of inspectEventPayloadSchema(def.payload as unknown as ZodTypeAny)) {
      errors.push(
        `[EVENT_PAYLOAD_${issue.problem.toUpperCase()}] ${m} : ${def.name} ${issue.path}`,
      );
    }
  }

  // Règles d'échéance (registre 04 §2).
  const seenRules = new Set<string>();
  for (const rule of manifest.deadlineRules) {
    if (rule.module !== m) errors.push(`[RULE_MODULE] ${m} : ${rule.code}`);
    if (!rule.code.startsWith(ruleCodePrefixFor(m)))
      errors.push(`[RULE_PREFIX] ${m} : ${rule.code}`);
    if (seenRules.has(rule.code)) errors.push(`[RULE_DUPLICATE] ${m} : ${rule.code}`);
    seenRules.add(rule.code);
    const reg = findRegisteredRule(rule.code);
    if (!reg) errors.push(`[RULE_UNREGISTERED] ${m} : ${rule.code}`);
    else if (reg.module !== m) errors.push(`[RULE_OWNER] ${m} : ${rule.code}`);
    else if (reg.status !== 'active') errors.push(`[RULE_STATUS] ${m} : ${rule.code}`);
    else if (reg.shape !== null && reg.shape !== rule.computation.kind) {
      errors.push(`[RULE_SHAPE] ${m} : ${rule.code}`);
    }
  }

  // Abonnements (« déclaration des deux côtés », 04 §3.2 règle 3).
  for (const sub of manifest.subscriptions ?? []) {
    if (!eventSubscriptionDefSchema.safeParse(sub).success) {
      errors.push(`[SUBSCRIPTION_FORMAT] ${m} : ${sub.consumer}`);
      continue;
    }
    if (!sub.consumer.startsWith(`${m}.`))
      errors.push(`[SUBSCRIPTION_CONSUMER] ${m} : ${sub.consumer}`);
    const reg = findRegisteredEvent(sub.event);
    if (!reg) {
      errors.push(`[SUBSCRIPTION_UNREGISTERED] ${m} : ${sub.event}`);
      continue;
    }
    if (reg.emitter === m) errors.push(`[SUBSCRIPTION_SELF] ${m} : ${sub.event}`);
    if (![...reg.declaredConsumers, ...reg.announcedConsumers].includes(m)) {
      errors.push(`[SUBSCRIPTION_UNDECLARED] ${m} : ${sub.event}`);
    }
  }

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
