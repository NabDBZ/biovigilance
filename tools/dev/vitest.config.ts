import { defineConfig } from 'vitest/config';

// Tests unitaires seulement ; le passage Playwright (`e2e/`) se lance par `pnpm test:e2e`.
export default defineConfig({
  test: { include: ['test/**/*.test.ts'] },
});
