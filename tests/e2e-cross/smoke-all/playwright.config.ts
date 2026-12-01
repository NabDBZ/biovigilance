/**
 * Test de fumée de l'application complète (INT-FINAL) : pile `pnpm dev:all` sur une base jetable
 * (`biovigil_e2e_smoke`), ports propres, puis connexion et écran principal de chaque module pour
 * chaque rôle concerné.
 *
 * ```bash
 * pnpm --filter @biovigil/tools-dev exec playwright test -c ../../tests/e2e-cross/smoke-all
 * ```
 *
 * Ports : `SMOKE_WEB_PORT` (3713), `SMOKE_API_PORT` (3712), `SMOKE_ISSUER_PORT` (3714),
 * `SMOKE_SIM_PORT` (3715). Si une pile tourne déjà sur ces ports, elle est réutilisée (et sa base
 * n'est pas supprimée). Chromium préinstallé (`/opt/pw-browsers`) ; `--trace off`.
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
const port = (name: string, d: number) => Number(process.env[name] ?? d);
export const SMOKE_PORTS = {
  web: port('SMOKE_WEB_PORT', 3713),
  api: port('SMOKE_API_PORT', 3712),
  issuer: port('SMOKE_ISSUER_PORT', 3714),
  sim: port('SMOKE_SIM_PORT', 3715),
};
/** Base jetable (supprimée par `teardown.ts` si la pile a été lancée par ce passage). */
export const SMOKE_DATABASE_URL =
  process.env.SMOKE_DATABASE_URL ??
  'postgresql://biovigil:biovigil@localhost:5432/biovigil_e2e_smoke';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  globalTeardown: './teardown.ts',
  timeout: 300_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${SMOKE_PORTS.web}`,
    trace: 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm dev:all --skip-build',
    cwd: '../../..',
    url: `http://localhost:${SMOKE_PORTS.web}/fr`,
    env: {
      DATABASE_URL: SMOKE_DATABASE_URL,
      DEV_WEB_PORT: String(SMOKE_PORTS.web),
      DEV_API_PORT: String(SMOKE_PORTS.api),
      DEV_ISSUER_PORT: String(SMOKE_PORTS.issuer),
      DEV_SIM_PORT: String(SMOKE_PORTS.sim),
    },
    reuseExistingServer: true,
    timeout: 600_000,
    stdout: 'ignore',
  },
});
