import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Les tests base de données créent une base jetable et appliquent les migrations.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    coverage: { include: ['src/**'], exclude: ['src/**/__tests__/**'] },
  },
});
