import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Corpus de référence (OQ du générateur) : lu par les tests, jamais exécuté.
    exclude: ['test/fixtures/**', 'node_modules/**'],
    coverage: { include: ['src/**'], exclude: ['src/cli.ts'] },
  },
});
