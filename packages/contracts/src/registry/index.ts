/**
 * Registres transverses transcrits en code (`04_registres_transverses.md` §2 et §3 ; lot M0-59) :
 * règles d'échéance (`RULE_CODE`), préfixes d'événements et événements, avec des fonctions de
 * consultation et de contrôle utilisées par la CI (`lint:registry`) et par M0 au démarrage.
 *
 * @packageDocumentation
 */
import type { ModuleCode } from '../common.js';
import { ruleCodePrefixFor } from '../deadlines.js';
import { EVENT_PREFIXES, EVENT_REGISTRY, RETIRED_EVENTS } from './event-prefixes.js';
import { RULE_CODE_REGISTRY } from './rule-codes.js';
import type { EventRegistryEntry, RetiredEventEntry, RuleRegistryEntry } from './types.js';

export * from './types.js';
export * from './rule-codes.js';
export * from './event-prefixes.js';

/** Préfixes d'événements d'un module (ex. `m5` → `homologation`, `regwatch`). */
export function eventPrefixesOf(module: ModuleCode): string[] {
  return EVENT_PREFIXES.filter((p) => p.module === module).map((p) => p.prefix);
}

/** Module propriétaire du préfixe d'un nom d'événement, ou `undefined` si le préfixe est inconnu. */
export function moduleOfEventName(name: string): ModuleCode | undefined {
  const prefix = name.split('.')[0];
  return EVENT_PREFIXES.find((p) => p.prefix === prefix)?.module;
}

/** Format d'un nom d'événement : `préfixe.entité.verbe_passé`, en `snake_case`. */
export const EVENT_NAME_PATTERN = /^[a-z]+\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

/** Entrée du registre des événements, par nom. */
export function findRegisteredEvent(name: string): EventRegistryEntry | undefined {
  return EVENT_REGISTRY.find((e) => e.name === name);
}

/** Événement retiré (ligne barrée du §3.3), par nom. */
export function findRetiredEvent(name: string): RetiredEventEntry | undefined {
  return RETIRED_EVENTS.find((e) => e.name === name);
}

/** Entrée du registre des règles, par code (les gabarits `…<x>` reconnaissent leurs instances). */
export function findRegisteredRule(code: string): RuleRegistryEntry | undefined {
  const exact = RULE_CODE_REGISTRY.find((r) => r.code === code);
  if (exact) return exact;
  return RULE_CODE_REGISTRY.find(
    (r) => r.isPattern && code.startsWith(r.code.slice(0, r.code.indexOf('<'))),
  );
}

/** Préfixe attendu du code de règle d'un module (`CORE_` pour M0, sinon `M<n>_`). */
export { ruleCodePrefixFor };

/** Règles actives (datées) d'un module : celles que le module peut déclarer et planifier. */
export function activeRulesOf(module: ModuleCode): RuleRegistryEntry[] {
  return RULE_CODE_REGISTRY.filter((r) => r.module === module && r.status === 'active');
}

/** Problème détecté par un contrôle de registre. */
export interface RegistryIssue {
  code:
    | 'RULE_PREFIX'
    | 'RULE_DUPLICATE'
    | 'RULE_FORMAT'
    | 'EVENT_PREFIX_UNKNOWN'
    | 'EVENT_PREFIX_DUPLICATE'
    | 'EVENT_EMITTER_MISMATCH'
    | 'EVENT_DUPLICATE'
    | 'EVENT_FORMAT'
    | 'EVENT_CONSUMER_SELF';
  message: string;
}

const RULE_FORMAT = /^(CORE|M[1-7])_[A-Z0-9_]+(<[^>]+>)?$/;

/**
 * Contrôles d'intégrité des registres (INT-12) : préfixe `CORE_`/`M<n>_` du module et unicité
 * des `RULE_CODE` ; préfixe d'événement unique par module ; émetteur = module du préfixe ;
 * nom d'événement unique et bien formé.
 */
export function checkRegistryIntegrity(
  rules: readonly RuleRegistryEntry[] = RULE_CODE_REGISTRY,
  events: readonly EventRegistryEntry[] = EVENT_REGISTRY,
  prefixes: typeof EVENT_PREFIXES = EVENT_PREFIXES,
): RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    if (!RULE_FORMAT.test(r.code)) {
      issues.push({ code: 'RULE_FORMAT', message: `${r.code} (ligne ${r.row}) : format invalide` });
    }
    if (!r.code.startsWith(ruleCodePrefixFor(r.module))) {
      issues.push({
        code: 'RULE_PREFIX',
        message: `${r.code} (ligne ${r.row}) : préfixe attendu ${ruleCodePrefixFor(r.module)} pour ${r.module}`,
      });
    }
    if (seen.has(r.code)) {
      issues.push({ code: 'RULE_DUPLICATE', message: `${r.code} : code en double` });
    }
    seen.add(r.code);
  }
  const prefixOwner = new Map<string, ModuleCode>();
  for (const p of prefixes) {
    if (prefixOwner.has(p.prefix)) {
      issues.push({ code: 'EVENT_PREFIX_DUPLICATE', message: `préfixe ${p.prefix} en double` });
    }
    prefixOwner.set(p.prefix, p.module);
  }
  const names = new Set<string>();
  for (const e of events) {
    if (!EVENT_NAME_PATTERN.test(e.name)) {
      issues.push({ code: 'EVENT_FORMAT', message: `${e.name} : nom mal formé` });
    }
    const owner = prefixOwner.get(e.name.split('.')[0] ?? '');
    if (owner === undefined) {
      issues.push({ code: 'EVENT_PREFIX_UNKNOWN', message: `${e.name} : préfixe inconnu` });
    } else if (owner !== e.emitter) {
      issues.push({
        code: 'EVENT_EMITTER_MISMATCH',
        message: `${e.name} : émetteur ${e.emitter}, préfixe de ${owner}`,
      });
    }
    if (names.has(e.name)) issues.push({ code: 'EVENT_DUPLICATE', message: `${e.name} en double` });
    names.add(e.name);
    if ([...e.declaredConsumers, ...e.announcedConsumers].includes(e.emitter)) {
      issues.push({ code: 'EVENT_CONSUMER_SELF', message: `${e.name} : l'émetteur se consomme` });
    }
  }
  return issues;
}
