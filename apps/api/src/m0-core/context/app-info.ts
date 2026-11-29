/**
 * Versions de l'application et de ses composants (inventaire REQ-M0-003), lues dans les
 * `package.json` installés. Aucune valeur secrète.
 *
 * @packageDocumentation
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

function versionAt(path: string): string {
  const pkg = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown };
  return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
}

/**
 * Version d'un paquet installé (`0.0.0` si introuvable) : remonte depuis son point d'entrée
 * jusqu'au `package.json` qui porte son nom (fonctionne malgré un champ `exports`).
 */
export function packageVersion(name: string): string {
  try {
    let dir = dirname(require.resolve(name));
    for (let i = 0; i < 6; i++) {
      try {
        const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
          name?: unknown;
          version?: unknown;
        };
        if (pkg.name === name && typeof pkg.version === 'string') return pkg.version;
      } catch {
        // pas de package.json à ce niveau
      }
      dir = dirname(dir);
    }
  } catch {
    // paquet introuvable
  }
  return '0.0.0';
}

/** Version de `@biovigil/api` (même profondeur dans `src/` et `dist/`). */
export const API_VERSION = versionAt(new URL('../../../package.json', import.meta.url).pathname);

/** Version installée de `@biovigil/contracts`. */
export const CONTRACTS_VERSION = packageVersion('@biovigil/contracts');

/** Composants inventoriés. */
export function componentVersions(): { name: string; version: string }[] {
  return [
    { name: 'node', version: process.versions.node },
    { name: '@nestjs/core', version: packageVersion('@nestjs/core') },
    { name: '@nestjs/platform-fastify', version: packageVersion('@nestjs/platform-fastify') },
    { name: '@biovigil/contracts', version: CONTRACTS_VERSION },
  ];
}
