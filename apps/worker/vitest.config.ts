import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Les tests créent une base jetable (migrations) et des files Redis à usage unique.
    testTimeout: 180_000,
    hookTimeout: 180_000,
    // Une seule base et un seul Redis locaux : fichiers exécutés l'un après l'autre.
    fileParallelism: false,
    coverage: { include: ['src/**'] },
  },
});
