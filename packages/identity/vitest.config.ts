import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Les tests créent une base jetable et appliquent toutes les migrations : sous charge
    // (plusieurs suites en parallèle), la préparation dépasse les 10 s par défaut.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    coverage: { include: ['src/**'] },
  },
});
