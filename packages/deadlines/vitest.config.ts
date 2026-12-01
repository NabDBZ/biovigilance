import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Le calcul ne doit jamais dépendre du fuseau de la machine : on impose un fuseau éloigné
    // d'America/Toronto pour détecter toute dépendance implicite à l'heure locale.
    env: { TZ: 'Asia/Kolkata' },
    // Les tests d'intégration créent une base jetable (migrations) et des files Redis uniques.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
