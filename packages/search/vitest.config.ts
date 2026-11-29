import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Les tests créent une base PostgreSQL jetable (migrations de packages/db).
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
    coverage: { include: ['src/**'] },
  },
});
