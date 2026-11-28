/**
 * Contrôles du lint des registres (lot M0-59, INT-12) :
 * 1. chaque `RULE_CODE` porte le préfixe `CORE_` ou `M<n>_` de son module et est unique ;
 * 2. chaque événement déclaré dans `packages/contracts/src/events/**` a un préfixe du module
 *    émetteur et figure au registre avec ce même émetteur ;
 * 3. le registre généré est synchronisé avec `04_registres_transverses.md` ;
 * 4. les lignes « Synthèse » du §2 et du §3.3 correspondent aux tableaux (M0-59b) ;
 * plus, pour les manifestes de modules : événements publiés, règles déclarées, abonnements et
 * flags conformes aux registres et au contrat.
 */
import { readFile } from 'node:fs/promises';
import {
  featureFlagIssues,
  type BiovigilModuleManifest,
} from '../../../packages/contracts/src/manifest.js';
import type { ModuleCode } from '../../../packages/contracts/src/common.js';
import type { ZodTypeAny } from 'zod';
import {
  inspectEventPayloadSchema,
  type EventDef,
} from '../../../packages/contracts/src/events/index.js';
import {
  EVENT_NAME_PATTERN,
  EVENT_PREFIXES,
  EVENT_REGISTRY,
  RETIRED_EVENTS,
  RULE_CODE_REGISTRY,
  checkRegistryIntegrity,
  eventPrefixesOf,
  findRegisteredEvent,
  findRetiredEvent,
  findRegisteredRule,
  moduleOfEventName,
  ruleCodePrefixFor,
} from '../../../packages/contracts/src/registry/index.js';
import { EVENT_PREFIXES_FILE, RULE_CODES_FILE, generateRegistry } from './generate.js';
import {
  extractSection,
  extractSubsection,
  parseEventRegistry,
  parseRuleRegistry,
} from './parse-registry.js';

/** Résultat d'un contrôle : liste de messages d'erreur (vide = conforme). */
export type LintErrors = string[];

/** Vrai si la valeur ressemble à une {@link EventDef} (nom, version, schéma Zod, émetteur). */
export function isEventDef(value: unknown): value is EventDef {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.name === 'string' &&
    typeof v.schemaVersion === 'number' &&
    typeof v.owner === 'string' &&
    typeof v.payload === 'object' &&
    v.payload !== null &&
    typeof (v.payload as { safeParse?: unknown }).safeParse === 'function'
  );
}

/** Collecte les définitions d'événements exportées par un module (récursivement dans les objets). */
export function collectEventDefs(namespace: Record<string, unknown>): EventDef[] {
  const out = new Map<string, EventDef>();
  const visit = (v: unknown, depth: number) => {
    if (depth > 3) return;
    if (isEventDef(v)) {
      out.set(v.name, v);
      return;
    }
    if (Array.isArray(v)) v.forEach((x) => visit(x, depth + 1));
    else if (typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype) {
      Object.values(v).forEach((x) => visit(x, depth + 1));
    }
  };
  Object.values(namespace).forEach((v) => visit(v, 0));
  return [...out.values()];
}

/** Contrôle 1 (et intégrité des registres) : préfixes et unicité des RULE_CODE, préfixes d'événements. */
export function lintRegistries(): LintErrors {
  const errors = checkRegistryIntegrity().map((i) => `[${i.code}] ${i.message}`);
  for (const r of RETIRED_EVENTS) {
    if (findRegisteredEvent(r.name)) {
      errors.push(`[EVENT_RETIRED_ACTIVE] ${r.name} : à la fois retiré et en vigueur au registre`);
    }
  }
  return errors;
}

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

/** Contrôle 3 : les fichiers générés correspondent au markdown actuel. */
export async function lintRegistrySync(markdown: string): Promise<LintErrors> {
  const expected = await generateRegistry(markdown);
  const errors: LintErrors = [];
  const [rules, events] = await Promise.all([
    readFile(RULE_CODES_FILE, 'utf8'),
    readFile(EVENT_PREFIXES_FILE, 'utf8'),
  ]);
  if (rules !== expected.ruleCodes) {
    errors.push(
      '[REGISTRY_OUT_OF_SYNC] rule-codes.ts ne correspond plus à 04 §2 : exécuter `pnpm --filter @biovigil/tools-contracts gen:registry`',
    );
  }
  if (events !== expected.eventPrefixes) {
    errors.push(
      '[REGISTRY_OUT_OF_SYNC] event-prefixes.ts ne correspond plus à 04 §3 : exécuter `pnpm --filter @biovigil/tools-contracts gen:registry`',
    );
  }
  return errors;
}

/** Statistiques du registre (affichées par le lint). */
export function registryStats() {
  return {
    ruleCodes: RULE_CODE_REGISTRY.length,
    ruleRows: new Set(RULE_CODE_REGISTRY.map((r) => r.row)).size,
    activeRules: RULE_CODE_REGISTRY.filter((r) => r.status === 'active').length,
    prefixes: EVENT_PREFIXES.length,
    events: EVENT_REGISTRY.length,
    retiredEvents: RETIRED_EVENTS.length,
  };
}

/** Décompte du §2 recalculé à partir du tableau. */
export interface RuleSummary {
  rows: number;
  codes: number;
  inForce: number;
  retentionClasses: number;
  barriers: number;
  actions: number;
  dated: number;
  retired: number;
  byModule: Record<ModuleCode, { rows: number; inForce: number; dated: number }>;
}

/** Décompte du §3.3 recalculé à partir du tableau. */
export interface EventSummary {
  events: number;
  retired: number;
  consumed: number;
  traceability: number;
  announcedRows: number;
}

/** Calcule les décomptes des tableaux du §2 et du §3.3. */
export function computeRegistrySummaries(markdown: string): {
  rules: RuleSummary;
  events: EventSummary;
} {
  const entries = parseRuleRegistry(markdown).entries;
  const byRow = new Map<number, { module: ModuleCode; status: string }>();
  for (const e of entries) byRow.set(e.row, { module: e.module, status: e.status });
  const rows = [...byRow.values()];
  const count = (pred: (r: { module: ModuleCode; status: string }) => boolean) =>
    rows.filter(pred).length;
  const byModule = {} as RuleSummary['byModule'];
  for (const r of rows) {
    const m = (byModule[r.module] ??= { rows: 0, inForce: 0, dated: 0 });
    m.rows += 1;
    if (r.status !== 'retired') m.inForce += 1;
    if (r.status === 'active') m.dated += 1;
  }
  const parsed = parseEventRegistry(markdown);
  const consumed = parsed.events.filter(
    (e) => e.declaredConsumers.length + e.announcedConsumers.length > 0,
  ).length;
  return {
    rules: {
      rows: rows.length,
      codes: entries.length,
      inForce: count((r) => r.status !== 'retired'),
      retentionClasses: count((r) => r.status === 'retention_class'),
      barriers: count((r) => r.status === 'barrier'),
      actions: count((r) => r.status === 'action'),
      dated: count((r) => r.status === 'active'),
      retired: count((r) => r.status === 'retired'),
      byModule,
    },
    events: {
      events: parsed.events.length,
      retired: parsed.retired.length,
      consumed,
      traceability: parsed.events.length - consumed,
      announcedRows: parsed.events.filter((e) => e.announcedConsumers.length > 0).length,
    },
  };
}

function num(line: string, re: RegExp): number | undefined {
  const m = re.exec(line);
  return m ? Number(m[1]) : undefined;
}

/**
 * Contrôle 4 : les lignes « Synthèse » du §2 et du §3.3 donnent les décomptes exacts des
 * tableaux (lignes, codes, lignes en vigueur, classes de conservation, barrières, actions, règles
 * datées, lignes retirées, détail par module ; événements, retirés, consommés, de traçabilité,
 * lignes de la colonne 4).
 */
export function lintRegistrySummaries(markdown: string): LintErrors {
  const errors: LintErrors = [];
  const { rules, events } = computeRegistrySummaries(markdown);
  const check = (where: string, label: string, written: number | undefined, actual: number) => {
    if (written === undefined) {
      errors.push(`[SUMMARY_UNREADABLE] ${where} : « ${label} » introuvable dans la synthèse`);
    } else if (written !== actual) {
      errors.push(
        `[SUMMARY_MISMATCH] ${where} : ${label} = ${written} écrit, ${actual} au tableau`,
      );
    }
  };
  const s2 = extractSection(markdown, '2');
  const l2 = s2.split('\n').find((l) => l.startsWith('Synthèse'));
  if (!l2) {
    errors.push('[SUMMARY_UNREADABLE] 04 §2 : ligne « Synthèse » absente');
  } else {
    const w = '04 §2';
    check(w, 'lignes', num(l2, /\*\*(\d+) lignes\*\*/), rules.rows);
    check(w, 'codes', num(l2, /\((\d+) codes\b/), rules.codes);
    check(w, 'lignes en vigueur', num(l2, /(\d+) lignes en vigueur/), rules.inForce);
    check(
      w,
      'classes de conservation',
      num(l2, /(\d+) classes? de conservation/),
      rules.retentionClasses,
    );
    check(w, 'barrières', num(l2, /(\d+) barrières?/), rules.barriers);
    check(w, 'actions', num(l2, /(\d+) actions? \(pas de calcul\)/), rules.actions);
    check(w, 'règles datées', num(l2, /\*\*(\d+) règles datées\*\*/), rules.dated);
    check(w, 'lignes retirées', num(l2, /(\d+) lignes retirées/), rules.retired);
    const perModule = l2.split('Par module')[1] ?? '';
    for (const [m, v] of Object.entries(rules.byModule)) {
      const re = new RegExp(`\\b${m.toUpperCase()} (\\d+) / (\\d+) / (\\d+)`);
      const found = re.exec(perModule);
      if (!found) {
        errors.push(`[SUMMARY_UNREADABLE] ${w} : décompte de ${m.toUpperCase()} introuvable`);
        continue;
      }
      const written = [Number(found[1]), Number(found[2]), Number(found[3])];
      const actual = [v.rows, v.inForce, v.dated];
      if (written.join('/') !== actual.join('/')) {
        errors.push(
          `[SUMMARY_MISMATCH] ${w} : ${m.toUpperCase()} ${written.join(' / ')} écrit, ${actual.join(' / ')} au tableau`,
        );
      }
    }
  }
  const s33 = extractSubsection(extractSection(markdown, '3'), '3.3');
  const l3 = s33.split('\n').find((l) => l.startsWith('Synthèse'));
  if (!l3) {
    errors.push('[SUMMARY_UNREADABLE] 04 §3.3 : ligne « Synthèse » absente');
  } else {
    const w = '04 §3.3';
    check(w, 'événements', num(l3, /\*\*(\d+) événements\*\*/), events.events);
    check(w, 'retirés', num(l3, /\+ (\d+) lignes? ~~barrées?~~/), events.retired);
    check(w, 'consommés', num(l3, /(\d+) ont au moins un consommateur/), events.consumed);
    check(w, 'traçabilité', num(l3, /(\d+) sont de traçabilité/), events.traceability);
    check(w, 'colonne 4', num(l3, /(\d+) lignes portent des abonnements/), events.announcedRows);
  }
  return errors;
}
