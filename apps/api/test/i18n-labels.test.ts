/**
 * Libellés d'interface des codes techniques déclarés aux manifestes (défaut du guide n° 5) :
 * chaque flag (écran E16 « Paramètres et flags ») et chaque gabarit de notification (préférences,
 * boîte de réception) a un libellé FR et EN ; l'écran ne montre plus la clé brute.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { BiovigilModuleManifest } from '@biovigil/contracts';
import { M1_MANIFEST } from '@biovigil/contracts/m1';
import { M2_MANIFEST } from '@biovigil/contracts/m2';
import { M8_MANIFEST } from '@biovigil/contracts/m8';
import { M0_FEATURE_FLAGS } from '../src/m0-core/config/defaults.js';
import { M0_MANIFEST } from '../src/m0-core/platform/index.js';
import { M3_APP_MANIFEST } from '../src/m3-literature/common/manifest.js';
import { M4_MANIFEST } from '../src/m4-recalls/common/manifest.js';
import { M5_API_MANIFEST } from '../src/m5-regwatch/common/manifest.js';
import { M6_MANIFEST } from '../src/m6-submissions/common/manifest.js';
import { M7_API_MANIFEST } from '../src/m7-quality/common/manifest.js';

const MESSAGES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../packages/i18n/messages',
);
const NAMESPACES = ['core', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'];
const messages = Object.fromEntries(
  ['fr', 'en'].map((locale) => [
    locale,
    Object.fromEntries(
      NAMESPACES.map((ns) => [
        ns,
        JSON.parse(readFileSync(path.join(MESSAGES, locale, `${ns}.json`), 'utf8')) as unknown,
      ]),
    ),
  ]),
);
const label = (locale: string, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      messages[locale],
    );

const MANIFESTS: readonly BiovigilModuleManifest[] = [
  M0_MANIFEST,
  M1_MANIFEST,
  M2_MANIFEST,
  M3_APP_MANIFEST,
  M4_MANIFEST,
  M5_API_MANIFEST,
  M6_MANIFEST,
  M7_API_MANIFEST,
  M8_MANIFEST,
];

describe('libellés FR/EN des codes techniques', () => {
  const flags = [...M0_FEATURE_FLAGS, ...MANIFESTS.flatMap((m) => m.featureFlags ?? [])];

  it.each(flags.map((f) => [f.key, f.descriptionKey ?? `flags.${f.key}`]))(
    'flag %s : description %s',
    (_key, descriptionKey) => {
      expect(typeof label('fr', descriptionKey)).toBe('string');
      expect(typeof label('en', descriptionKey)).toBe('string');
    },
  );

  // Clé lue par l'écran des notifications : `core.work.notifications.templates.<code, _>`.
  const templates = MANIFESTS.flatMap((m) => m.notificationTemplates ?? []).map((t) => t.code);
  it.each(templates)('gabarit de notification %s', (code) => {
    const key = `core.work.notifications.templates.${code.replace(/[^a-z0-9]+/g, '_')}`;
    expect(typeof label('fr', key)).toBe('string');
    expect(typeof label('en', key)).toBe('string');
  });
});
