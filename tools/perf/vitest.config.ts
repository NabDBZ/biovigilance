import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['search/**/*.test.ts'],
    // Le test de charge crée une base jetable et 10 ans de données synthétiques.
    testTimeout: 300_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
