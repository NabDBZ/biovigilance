import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    // L'API ESLint charge eslint-plugin-react : premier lancement un peu lent.
    testTimeout: 30_000,
  },
});
