import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Chaque fichier crée sa base jetable et lance `prisma migrate deploy` : délais généreux.
    testTimeout: 120_000,
    hookTimeout: 180_000,
    coverage: { include: ['src/**', 'seed/**'] },
  },
});
