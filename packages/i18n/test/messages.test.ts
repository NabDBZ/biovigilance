import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  defaultLocale,
  flattenKeys,
  hasMessage,
  isLocale,
  locales,
  messages,
  namespaces,
} from '../src/index.js';

const messagesDir = fileURLToPath(new URL('../messages', import.meta.url));

describe('messages FR/EN (CLAUDE.md §2 « Langues »)', () => {
  it('le français est la langue par défaut et l’anglais est offert', () => {
    expect(defaultLocale).toBe('fr');
    expect([...locales]).toEqual(['fr', 'en']);
  });

  it('chaque langue a un fichier par espace de noms core, m1 … m8', () => {
    for (const locale of locales) {
      const files = readdirSync(`${messagesDir}/${locale}`).sort();
      expect(files).toEqual(namespaces.map((ns) => `${ns}.json`).sort());
      expect(Object.keys(messages[locale]).sort()).toEqual([...namespaces].sort());
    }
  });

  it.each(namespaces)('les clés FR et EN de « %s » sont identiques', (ns) => {
    expect(flattenKeys(messages.en[ns])).toEqual(flattenKeys(messages.fr[ns]));
  });

  it('aucun message n’est vide', () => {
    for (const locale of locales) {
      for (const key of flattenKeys(messages[locale])) {
        const value = key
          .split('.')
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)[part],
            messages[locale],
          );
        expect(typeof value === 'string' && value.trim().length > 0, `${locale}:${key}`).toBe(true);
      }
    }
  });

  it('les paramètres ICU ({…}) sont les mêmes en FR et en EN', () => {
    const params = (text: string) => [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
    for (const key of flattenKeys(messages.fr)) {
      const get = (locale: 'fr' | 'en') =>
        key
          .split('.')
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)[part],
            messages[locale],
          ) as string;
      expect(params(get('en')), key).toEqual(params(get('fr')));
    }
  });

  it('hasMessage et isLocale', () => {
    expect(hasMessage('fr', 'core.nav.home')).toBe(true);
    expect(hasMessage('en', 'm1.nav.main')).toBe(true);
    expect(hasMessage('fr', 'core.nav')).toBe(false);
    expect(hasMessage('fr', 'core.inexistant.cle')).toBe(false);
    expect(isLocale('fr')).toBe(true);
    expect(isLocale('de')).toBe(false);
  });
});
