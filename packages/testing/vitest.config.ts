import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'contract-tests/**/*.test.ts'],
    coverage: { include: ['src/**', 'contract-tests/**'] },
  },
});
