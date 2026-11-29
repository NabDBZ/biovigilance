/**
 * Vitest du paquet de test local de M1. Les sources testées vivent dans `apps/api/src/m1-icsr` et
 * `apps/api/tests/acceptance/m1`, hors de ce paquet : le greffon `resolveFromHarness` résout leurs
 * imports nus (`@biovigil/contracts`, `@nestjs/common`, `zod`…) comme s'ils venaient d'ici, puisque
 * `apps/api` n'a pas encore de `node_modules` (coquille M0-09 en cours).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, '..', 'api');
const ANCHOR = path.join(HERE, 'vitest.config.ts');

function resolveFromHarness(): Plugin {
  return {
    name: 'm1-resolve-from-harness',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !importer.startsWith(API)) return null;
      if (source.startsWith('.') || source.startsWith('/') || source.startsWith('\0')) return null;
      if (source.startsWith('node:')) return null;
      return this.resolve(source, ANCHOR, { ...options, skipSelf: true });
    },
  };
}

export default defineConfig({
  plugins: [resolveFromHarness()],
  server: { fs: { allow: [path.resolve(HERE, '..', '..')] } },
  test: {
    dir: API,
    include: ['src/m1-icsr/**/*.test.ts', 'tests/acceptance/m1/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    coverage: {
      provider: 'v8',
      allowExternal: true,
      include: [`${API}/src/m1-icsr/**/*.ts`],
      exclude: ['**/*.test.ts', '**/test-support/**'],
      reportsDirectory: path.join(HERE, 'coverage'),
    },
  },
});
