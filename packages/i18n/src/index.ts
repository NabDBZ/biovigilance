/**
 * @biovigil/i18n — messages d'interface FR/EN de BioVigil (CLAUDE.md §2 « Langues »).
 *
 * Les messages sont organisés par espace de noms de module : `core` (M0) puis `m1` à `m8`.
 * Chaque module ne modifie que ses fichiers `messages/{fr,en}/<module>.json`.
 * Le français est la langue par défaut ; l'anglais doit avoir exactement les mêmes clés
 * (vérifié par `test/messages.test.ts`).
 */
import enCore from '../messages/en/core.json' with { type: 'json' };
import enM1 from '../messages/en/m1.json' with { type: 'json' };
import enM2 from '../messages/en/m2.json' with { type: 'json' };
import enM3 from '../messages/en/m3.json' with { type: 'json' };
import enM4 from '../messages/en/m4.json' with { type: 'json' };
import enM5 from '../messages/en/m5.json' with { type: 'json' };
import enM6 from '../messages/en/m6.json' with { type: 'json' };
import enM7 from '../messages/en/m7.json' with { type: 'json' };
import enM8 from '../messages/en/m8.json' with { type: 'json' };
import frCore from '../messages/fr/core.json' with { type: 'json' };
import frM1 from '../messages/fr/m1.json' with { type: 'json' };
import frM2 from '../messages/fr/m2.json' with { type: 'json' };
import frM3 from '../messages/fr/m3.json' with { type: 'json' };
import frM4 from '../messages/fr/m4.json' with { type: 'json' };
import frM5 from '../messages/fr/m5.json' with { type: 'json' };
import frM6 from '../messages/fr/m6.json' with { type: 'json' };
import frM7 from '../messages/fr/m7.json' with { type: 'json' };
import frM8 from '../messages/fr/m8.json' with { type: 'json' };

/** Langues de l'interface ; `fr` est la langue par défaut. */
export const locales = ['fr', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'fr';

/** Espaces de noms des messages : un par module (M0 = `core`). */
export const namespaces = ['core', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'] as const;
export type Namespace = (typeof namespaces)[number];

/** Le français est la référence de structure ; l'anglais doit s'y conformer. */
const fr = {
  core: frCore,
  m1: frM1,
  m2: frM2,
  m3: frM3,
  m4: frM4,
  m5: frM5,
  m6: frM6,
  m7: frM7,
  m8: frM8,
};

export type Messages = typeof fr;

const en: Messages = {
  core: enCore,
  m1: enM1,
  m2: enM2,
  m3: enM3,
  m4: enM4,
  m5: enM5,
  m6: enM6,
  m7: enM7,
  m8: enM8,
};

export const messages: Record<Locale, Messages> = { fr, en };

type Join<K extends string, P extends string> = `${K}.${P}`;

/** Chemins pointés de toutes les feuilles d'un objet de messages (ex. `core.nav.home`). */
export type LeafKeys<T> = {
  [K in keyof T & string]: T[K] extends string ? K : Join<K, LeafKeys<T[K]>>;
}[keyof T & string];

/** Clé de message complète, préfixée par l'espace de noms (ex. `m1.nav.main`). */
export type MessageKey = LeafKeys<Messages>;

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

export function getMessages(locale: Locale): Messages {
  return messages[locale];
}

/** Liste triée des chemins pointés des feuilles d'un objet de messages. */
export function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key))
    .sort();
}

/** Vrai si `key` désigne un message existant dans la langue donnée. */
export function hasMessage(locale: Locale, key: string): boolean {
  let node: unknown = messages[locale];
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}
