/**
 * Contrôles purs des manifestes de modules (lint des registres, INT-12 ; demande
 * `2026-11-28-m0-lint-manifeste`, contrats 0.3.0) : événements publiés, règles d'échéance,
 * abonnements et flags conformes aux registres `04_registres_transverses.md` et au contrat.
 *
 * Sans accès au système de fichiers : importés par `tools/contracts` (CI) **et** par `apps/api`
 * (refus de démarrer sur un manifeste non conforme). Les messages ne contiennent que des codes.
 *
 * @packageDocumentation
 */
import type { ZodTypeAny } from 'zod';
import { inspectEventPayloadSchema, type EventDef } from '../events/index.js';
import { featureFlagIssues, type BiovigilModuleManifest } from '../manifest.js';
import {
  EVENT_NAME_PATTERN,
  eventPrefixesOf,
  findRegisteredEvent,
  findRegisteredRule,
  findRetiredEvent,
  moduleOfEventName,
  ruleCodePrefixFor,
} from './index.js';

/** Résultat d'un contrôle : liste de messages d'erreur (vide = conforme). */
export type LintErrors = string[];

/** Contrôle 2 : événements déclarés dans les contrats (préfixe du module émetteur, registre). */
export function lintEventDefs(defs: readonly EventDef[]): LintErrors {
  const errors: LintErrors = [];
  for (const def of defs) {
    if (!EVENT_NAME_PATTERN.test(def.name)) {
      errors.push(`[EVENT_FORMAT] ${def.name} : nom attendu préfixe.entité.verbe_passé`);
    }
    const prefixOwner = moduleOfEventName(def.name);
    if (prefixOwner === undefined) {
      errors.push(`[EVENT_PREFIX_UNKNOWN] ${def.name} : préfixe absent du registre 04 §3.1`);
    } else if (prefixOwner !== def.owner) {
      errors.push(
        `[EVENT_PREFIX_OWNER] ${def.name} : déclaré par ${def.owner}, mais le préfixe appartient à ${prefixOwner} (préfixes de ${def.owner} : ${eventPrefixesOf(def.owner).join(', ') || 'aucun'})`,
      );
    }
    const registered = findRegisteredEvent(def.name);
    if (!registered && findRetiredEvent(def.name)) {
      errors.push(`[EVENT_RETIRED] ${def.name} : retiré du registre 04 §3.3 (ligne barrée)`);
    } else if (!registered) {
      errors.push(`[EVENT_UNREGISTERED] ${def.name} : absent du registre 04 §3.3`);
    } else if (registered.emitter !== def.owner) {
      errors.push(
        `[EVENT_EMITTER] ${def.name} : émetteur au registre ${registered.emitter}, déclaré par ${def.owner}`,
      );
    }
    if (!Number.isInteger(def.schemaVersion) || def.schemaVersion < 1) {
      errors.push(`[EVENT_SCHEMA_VERSION] ${def.name} : schemaVersion entier ≥ 1 attendu`);
    }
    // Règle « pas de PII dans les charges utiles » (04 §3.2, règle 6) et objets stricts.
    for (const issue of inspectEventPayloadSchema(def.payload as ZodTypeAny)) {
      errors.push(`[EVENT_PAYLOAD_${issue.problem.toUpperCase()}] ${def.name} : ${issue.path}`);
    }
  }
  return errors;
}

/** Contrôles d'un manifeste de module : événements, règles d'échéance, abonnements. */
export function lintManifest(manifest: BiovigilModuleManifest): LintErrors {
  const m = manifest.module;
  const errors: LintErrors = [];
  for (const def of manifest.events) {
    if (def.owner !== m) {
      errors.push(`[MANIFEST_EVENT_OWNER] ${m} : ${def.name} a pour émetteur ${def.owner}`);
    }
  }
  errors.push(...lintEventDefs(manifest.events).map((e) => `${m} : ${e}`));
  const seenRules = new Set<string>();
  for (const rule of manifest.deadlineRules) {
    if (rule.module !== m) {
      errors.push(`[RULE_MODULE] ${m} : ${rule.code} déclarée pour le module ${rule.module}`);
    }
    if (!rule.code.startsWith(ruleCodePrefixFor(m))) {
      errors.push(`[RULE_PREFIX] ${m} : ${rule.code} doit commencer par ${ruleCodePrefixFor(m)}`);
    }
    if (seenRules.has(rule.code)) errors.push(`[RULE_DUPLICATE] ${m} : ${rule.code} en double`);
    seenRules.add(rule.code);
    const reg = findRegisteredRule(rule.code);
    if (!reg) {
      errors.push(`[RULE_UNREGISTERED] ${m} : ${rule.code} absente du registre 04 §2`);
    } else if (reg.module !== m) {
      errors.push(`[RULE_OWNER] ${m} : ${rule.code} appartient à ${reg.module} au registre`);
    } else if (reg.status !== 'active') {
      errors.push(
        `[RULE_STATUS] ${m} : ${rule.code} a le statut « ${reg.status} » au registre (pas une règle datée du moteur)`,
      );
    } else if (reg.shape !== null && reg.shape !== rule.computation.kind) {
      errors.push(
        `[RULE_SHAPE] ${m} : ${rule.code} est « ${reg.shape} » au registre, « ${rule.computation.kind} » au manifeste`,
      );
    }
  }
  for (const sub of manifest.subscriptions ?? []) {
    if (!sub.consumer.startsWith(`${m}.`)) {
      errors.push(`[SUBSCRIPTION_CONSUMER] ${m} : consommateur ${sub.consumer} hors du module`);
    }
    const reg = findRegisteredEvent(sub.event);
    if (!reg) {
      errors.push(
        findRetiredEvent(sub.event)
          ? `[SUBSCRIPTION_RETIRED] ${m} : ${sub.event} est retiré du registre 04 §3.3`
          : `[SUBSCRIPTION_UNREGISTERED] ${m} : ${sub.event} absent du registre 04 §3.3`,
      );
      continue;
    }
    if (reg.emitter === m) {
      errors.push(`[SUBSCRIPTION_SELF] ${m} : abonné à son propre événement ${sub.event}`);
    }
    if (![...reg.declaredConsumers, ...reg.announcedConsumers].includes(m)) {
      errors.push(
        `[SUBSCRIPTION_UNDECLARED] ${m} : abonné à ${sub.event} sans figurer parmi ses consommateurs au registre (demande de contrat)`,
      );
    }
  }
  for (const issue of featureFlagIssues(m, manifest.featureFlags)) {
    errors.push(`[FEATURE_FLAG] ${m} : ${issue}`);
  }
  return errors;
}

/** Contrôles croisés d'un ensemble de manifestes (un manifeste par module ; émetteur unique). */
export function lintManifests(manifests: readonly BiovigilModuleManifest[]): LintErrors {
  const errors: LintErrors = [];
  const modules = new Set<string>();
  const publishers = new Map<string, string>();
  for (const man of manifests) {
    if (modules.has(man.module))
      errors.push(`[MANIFEST_DUPLICATE] ${man.module} : deux manifestes`);
    modules.add(man.module);
    errors.push(...lintManifest(man));
    for (const e of man.events) {
      const other = publishers.get(e.name);
      if (other && other !== man.module) {
        errors.push(`[EVENT_MULTI_EMITTER] ${e.name} publié par ${other} et ${man.module}`);
      }
      publishers.set(e.name, man.module);
    }
  }
  return errors;
}
