/**
 * Passage Playwright de la démo D1 contre l'API **réelle** (test de fumée de bout en bout) : la
 * pile complète de `pnpm dev:all` (base jetable `biovigil_e2e`, émetteur OIDC de développement,
 * API, travailleur, web en `next dev`), puis `/fr/documents` dans Chromium.
 *
 * `pnpm --filter @biovigil/tools-dev test:e2e` (base supprimée à la fin). Chromium préinstallé
 * (`/opt/pw-browsers`), jamais `playwright install` ; `--trace off`.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

function chromiumExecutable(): string | undefined {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  if (!existsSync(root)) return undefined;
  for (const dir of readdirSync(root).filter((n) => /^chromium-\d+$/.test(n))) {
    for (const sub of ['chrome-linux64', 'chrome-linux']) {
      const bin = join(root, dir, sub, 'chrome');
      if (existsSync(bin)) return bin;
    }
  }
  return undefined;
}

const executablePath = chromiumExecutable();
/** Base jetable de la démo (supprimée par `e2e/teardown.ts`). */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://biovigil:biovigil@localhost:5432/biovigil_e2e';

export default defineConfig({
  testDir: 'e2e',
  testMatch: /.*\.spec\.ts/,
  globalTeardown: './e2e/teardown.ts',
  timeout: 120_000,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm dev:all',
    cwd: '../..',
    url: 'http://localhost:3000/fr',
    env: { DATABASE_URL: E2E_DATABASE_URL },
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
    stdout: 'ignore',
  },
});
