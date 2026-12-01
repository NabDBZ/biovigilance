/**
 * Génération des fichiers du registre (`packages/contracts/src/registry/{rule-codes,event-prefixes}.ts`)
 * à partir de `docs/specs/04_registres_transverses.md`.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { parseEventRegistry, parseRuleRegistry } from './parse-registry.js';

const here = dirname(fileURLToPath(import.meta.url));

/** Racine du dépôt. */
export const REPO_ROOT = resolve(here, '../../..');
/** Registre source. */
export const REGISTRY_MARKDOWN = resolve(REPO_ROOT, 'docs/specs/04_registres_transverses.md');
/** Fichier généré des règles d'échéance. */
export const RULE_CODES_FILE = resolve(REPO_ROOT, 'packages/contracts/src/registry/rule-codes.ts');
/** Fichier généré des préfixes et des événements. */
export const EVENT_PREFIXES_FILE = resolve(
  REPO_ROOT,
  'packages/contracts/src/registry/event-prefixes.ts',
);

const HEADER = (section: string) =>
  `/**\n * FICHIER GÉNÉRÉ — ne pas modifier à la main.\n * Source : docs/specs/04_registres_transverses.md ${section}.\n * Régénérer : pnpm --filter @biovigil/tools-contracts gen:registry\n * Vérifié en CI : pnpm --filter @biovigil/tools-contracts lint:registry\n *\n * @packageDocumentation\n */\n`;

async function format(code: string, filepath: string): Promise<string> {
  const options = (await prettier.resolveConfig(filepath)) ?? {};
  return prettier.format(code, { ...options, filepath });
}

/** Contenu attendu des deux fichiers générés. */
export interface GeneratedRegistry {
  ruleCodes: string;
  eventPrefixes: string;
}

/** Génère le contenu (formaté par Prettier) des fichiers du registre. */
export async function generateRegistry(markdown: string): Promise<GeneratedRegistry> {
  const rules = parseRuleRegistry(markdown);
  const events = parseEventRegistry(markdown);
  const ruleCodes =
    HEADER('§2 (registre unique des règles d’échéance)') +
    `import type { RuleRegistryEntry } from './types.js';\n\n` +
    `/** Empreinte SHA-256 du §2 au moment de la génération. */\n` +
    `export const RULE_REGISTRY_SOURCE_SHA256 = ${JSON.stringify(rules.sourceSha256)};\n\n` +
    `/** Registre des RULE_CODE (une entrée par code ; lignes groupées développées). */\n` +
    `export const RULE_CODE_REGISTRY: readonly RuleRegistryEntry[] = ${JSON.stringify(rules.entries)};\n`;
  const eventPrefixes =
    HEADER('§3.1 (préfixes) et §3.3 (événements)') +
    `import type { EventPrefixEntry, EventRegistryEntry, RetiredEventEntry } from './types.js';\n\n` +
    `/** Empreinte SHA-256 du §3 au moment de la génération. */\n` +
    `export const EVENT_REGISTRY_SOURCE_SHA256 = ${JSON.stringify(events.sourceSha256)};\n\n` +
    `/** Préfixes d'événements : un préfixe = un seul module émetteur (§3.1). */\n` +
    `export const EVENT_PREFIXES: readonly EventPrefixEntry[] = ${JSON.stringify(events.prefixes)};\n\n` +
    `/** Registre des événements : émetteur unique et consommateurs (§3.3). */\n` +
    `export const EVENT_REGISTRY: readonly EventRegistryEntry[] = ${JSON.stringify(events.events)};\n\n` +
    `/** Événements retirés (lignes barrées du §3.3) : ni publiés ni consommés. */\n` +
    `export const RETIRED_EVENTS: readonly RetiredEventEntry[] = ${JSON.stringify(events.retired)};\n`;
  return {
    ruleCodes: await format(ruleCodes, RULE_CODES_FILE),
    eventPrefixes: await format(eventPrefixes, EVENT_PREFIXES_FILE),
  };
}

/** Lit le registre markdown du dépôt. */
export async function readRegistryMarkdown(path = REGISTRY_MARKDOWN): Promise<string> {
  return readFile(path, 'utf8');
}
