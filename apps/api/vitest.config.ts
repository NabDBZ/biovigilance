import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests de la coquille (`test/**`), tests unitaires des modules (`src/**`) et tests
    // d'acceptation Gherkin exécutables (`tests/acceptance/**`).
    include: ['test/**/*.test.ts', 'src/**/*.test.ts', 'tests/acceptance/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    coverage: {
      include: ['src/**'],
      exclude: ['src/main.ts', 'src/**/*.test.ts', 'src/**/test-support/**'],
    },
  },
});
