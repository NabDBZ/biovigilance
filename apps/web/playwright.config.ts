import { defineConfig, devices } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
/** API simulée (gestionnaires MSW de `@biovigil/testing`, `tests/mock-api`). */
const MOCK_API_PORT = Number(process.env.MOCK_API_PORT ?? 4010);
const MOCK_API_URL = `http://127.0.0.1:${MOCK_API_PORT}`;

/**
 * Chromium préinstallé : si la révision attendue par @playwright/test n'est pas présente dans
 * PLAYWRIGHT_BROWSERS_PATH, on utilise le binaire Chromium disponible (jamais `playwright install`).
 * `E2E_CHROMIUM_PATH` permet de forcer un chemin.
 */
function chromiumExecutable(): string | undefined {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  if (!existsSync(root)) return undefined;
  const candidates = readdirSync(root)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const dir of candidates) {
    for (const sub of ['chrome-linux64', 'chrome-linux']) {
      const bin = join(root, dir, sub, 'chrome');
      if (existsSync(bin)) return bin;
    }
  }
  return undefined;
}

const executablePath = chromiumExecutable();

export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'a11y/**/*.spec.ts'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // API simulée : documents, signatures (réauthentification simulée), exports, échéances.
      command: 'pnpm exec tsx tests/mock-api/server.ts',
      url: `${MOCK_API_URL}/health`,
      env: { MOCK_API_PORT: String(MOCK_API_PORT), E2E_PORT: String(PORT) },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // Construit l'application et ses paquets (@biovigil/ui, @biovigil/i18n), puis la sert.
      command: `pnpm --filter "@biovigil/web..." run build && pnpm exec next start -p ${PORT}`,
      url: `${BASE_URL}/fr`,
      env: { NEXT_PUBLIC_API_BASE_URL: MOCK_API_URL },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
