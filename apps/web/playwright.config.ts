import { defineConfig, devices } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;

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
  testDir: 'tests/e2e',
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
  webServer: {
    // Construit l'application et ses paquets (@biovigil/ui, @biovigil/i18n), puis la sert.
    command: `pnpm --filter "@biovigil/web..." run build && pnpm exec next start -p ${PORT}`,
    url: `${BASE_URL}/fr`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
