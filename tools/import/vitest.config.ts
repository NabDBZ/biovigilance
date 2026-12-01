import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    coverage: { include: ['biomed-legacy/**'], exclude: ['biomed-legacy/cli.ts'] },
  },
});
