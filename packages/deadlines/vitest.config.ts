import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Le calcul ne doit jamais dépendre du fuseau de la machine : on impose un fuseau éloigné
    // d'America/Toronto pour détecter toute dépendance implicite à l'heure locale.
    env: { TZ: 'Asia/Kolkata' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
