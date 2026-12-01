import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Stockage (M0-18) : tests sous src/ ; rendu et éditeur (M0-26, M0-30) : tests sous test/.
    include: ['src/**/*.test.ts', 'test/**/*.test.{ts,tsx}'],
    // Les tests base de données créent une base jetable et appliquent les migrations.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Composants React : couverts par Playwright (apps/web/tests/e2e/editor.spec.ts).
      exclude: ['src/**/__tests__/**', 'src/editor/core/react/**'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
