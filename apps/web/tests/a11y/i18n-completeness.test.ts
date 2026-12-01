/**
 * M0-56 — complétude i18n FR/EN : 0 clé manquante ni vide, variables ICU identiques, clés
 * littérales utilisées par les composants présentes dans les deux langues, formats de date fr-CA
 * et en-CA. Aucune donnée.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { flattenKeys, messages } from '@biovigil/i18n';

const appDir = fileURLToPath(new URL('../../app', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|mts)$/.test(n) ? [p] : [];
  });
}

const flat = (locale: 'fr' | 'en') => new Map(flattenKeys(messages[locale]).map((k) => [k, k]));

function valueAt(locale: 'fr' | 'en', key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
      messages[locale],
    );
}

const placeholders = (s: string): string[] =>
  [...s.matchAll(/\{\s*([A-Za-z0-9_]+)\s*[,}]/g)].map((m) => m[1] ?? '').sort();

describe('M0-56 — complétude FR/EN', () => {
  it('0 clé manquante ni vide : mêmes clés, aucune valeur vide', () => {
    const fr = [...flat('fr').keys()].sort();
    const en = [...flat('en').keys()].sort();
    expect(en.filter((k) => !fr.includes(k))).toEqual([]);
    expect(fr.filter((k) => !en.includes(k))).toEqual([]);
    for (const locale of ['fr', 'en'] as const) {
      const empty = fr.filter((k) => {
        const v = valueAt(locale, k);
        return typeof v === 'string' && v.trim() === '';
      });
      expect(empty, `valeurs vides (${locale})`).toEqual([]);
    }
  });

  it('les variables ICU sont identiques en FR et en EN', () => {
    const diffs: string[] = [];
    for (const k of flat('fr').keys()) {
      const f = valueAt('fr', k);
      const e = valueAt('en', k);
      if (typeof f !== 'string' || typeof e !== 'string') continue;
      if (placeholders(f).join() !== placeholders(e).join()) diffs.push(k);
    }
    expect(diffs).toEqual([]);
  });

  it("les clés littérales des composants (t('clé')) existent en FR et en EN", () => {
    const missing: string[] = [];
    for (const file of files(appDir)) {
      const src = readFileSync(file, 'utf8');
      const decls = [
        ...src.matchAll(
          /const\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*['"]([\w.]+)['"]\s*\)/g,
        ),
      ];
      // Un seul nom de variable par espace de noms : on ne résout que les cas sans ambiguïté.
      const byVar = new Map<string, Set<string>>();
      for (const d of decls) {
        const set = byVar.get(d[1] ?? '') ?? new Set<string>();
        set.add(d[2] ?? '');
        byVar.set(d[1] ?? '', set);
      }
      for (const [name, nss] of byVar) {
        if (nss.size !== 1) continue;
        const ns = [...nss][0] ?? '';
        for (const m of src.matchAll(new RegExp(`\\b${name}(?:\\.rich)?\\(\\s*'([\\w.]+)'`, 'g'))) {
          const key = `${ns}.${m[1]}`;
          for (const locale of ['fr', 'en'] as const) {
            if (valueAt(locale, key) === undefined) {
              missing.push(`${locale}:${key} (${path.relative(appDir, file)})`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('formats de date : fr-CA (aaaa-mm-jj, 24 h) et en-CA ; fuseau America/Toronto', () => {
    const d = new Date('2027-03-02T15:30:00Z');
    const opts: Intl.DateTimeFormatOptions = {
      timeZone: 'America/Toronto',
      dateStyle: 'medium',
      timeStyle: 'short',
    };
    expect(new Intl.DateTimeFormat('fr-CA', opts).format(d)).toMatch(/2 mars 2027/);
    expect(new Intl.DateTimeFormat('en-CA', opts).format(d)).toMatch(/Mar 2, 2027/);
    const iso = { timeZone: 'America/Toronto' } as const;
    expect(new Intl.DateTimeFormat('fr-CA', iso).format(d)).toBe('2027-03-02');
    expect(new Intl.DateTimeFormat('en-CA', iso).format(d)).toBe('2027-03-02');
  });
});
