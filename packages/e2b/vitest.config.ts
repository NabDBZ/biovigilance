import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/index.ts'],
      reporter: ['text', 'json-summary'],
      // CLAUDE.md §3 : couverture ≥ 80 % sur la validation XML et la génération.
      thresholds: { lines: 80, branches: 80, functions: 80, statements: 80 },
    },
  },
});
