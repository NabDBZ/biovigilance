/**
 * Test de fumée de l'application complète (INT-FINAL) sur la pile réelle (`pnpm dev:all`) :
 * pour chaque compte synthétique, connexion par l'émetteur OIDC de développement (MFA simulée),
 * puis écran principal de chaque module visible dans sa navigation (M0 à M7 ; M8 s'il est
 * monté). Échec sur toute réponse 4xx/5xx inattendue de l'API, toute erreur de page et toute
 * erreur de console. Données 100 % synthétiques (jeu `seed/synthetic` + données de démonstration
 * marquées SYNTHÉTIQUE). REQ-M0-013 REQ-M0-003.
 */
import { expect, test, type Page } from '@playwright/test';
import { SMOKE_PORTS } from './playwright.config.js';

const API = `http://localhost:${SMOKE_PORTS.api}`;
const WEB = `http://localhost:${SMOKE_PORTS.web}`;

/** Écran principal de chaque module (chemin sans la langue). */
export const MAIN_SCREENS: readonly { module: string; href: string }[] = [
  { module: 'm0', href: '/' },
  { module: 'm0', href: '/tasks' },
  { module: 'm0', href: '/deadlines' },
  { module: 'm0', href: '/documents' },
  { module: 'm0', href: '/search' },
  { module: 'm0', href: '/imports' },
  { module: 'm0', href: '/referentials' },
  { module: 'm0', href: '/audit' },
  { module: 'm0', href: '/inspection' },
  { module: 'm0', href: '/admin/users' },
  { module: 'm0', href: '/admin/config' },
  { module: 'm0', href: '/admin/templates' },
  { module: 'm0', href: '/admin/retention' },
  { module: 'm0', href: '/admin/system' },
  { module: 'm0', href: '/privacy' },
  { module: 'm1', href: '/pv/cases' },
  { module: 'm2', href: '/m2' },
  { module: 'm3', href: '/m3' },
  { module: 'm4', href: '/m4' },
  { module: 'm5', href: '/registration' },
  { module: 'm6', href: '/submissions' },
  { module: 'm7', href: '/quality' },
  { module: 'm8', href: '/stats' },
];

/** Comptes synthétiques (un par rôle) et écrans qu'ils doivent au moins voir. */
const ACCOUNTS: readonly { hint: string; expects: string[] }[] = [
  { hint: 'pv_specialist', expects: ['/documents', '/pv/cases', '/m2', '/m3'] },
  { hint: 'qa', expects: ['/documents', '/m4', '/quality'] },
  { hint: 'pv_head', expects: ['/documents', '/pv/cases', '/m2', '/submissions', '/stats'] },
  {
    hint: 'regulatory_affairs',
    expects: ['/referentials', '/registration', '/m4', '/submissions'],
  },
  { hint: 'qp_rsd', expects: ['/m4'] },
  { hint: 'medical_reviewer', expects: ['/pv/cases'] },
  { hint: 'privacy_officer', expects: [] },
  { hint: 'read_only_auditor', expects: ['/audit'] },
  { hint: 'executive_reader', expects: ['/stats'] },
  { hint: 'admin_system', expects: ['/admin/users', '/admin/system'] },
];

/**
 * Réponses 4xx attendues (non bloquantes) : sondes de session avant connexion et ressources
 * facultatives. Toute autre réponse ≥ 400 de l'API fait échouer le test.
 */
const EXPECTED_4XX: readonly RegExp[] = [/\/api\/v1\/m0\/me(\?|$)/];

interface Problem {
  screen: string;
  kind: 'http' | 'console' | 'pageerror' | 'navigation';
  detail: string;
}

async function login(page: Page, hint: string): Promise<void> {
  await page.goto(`${API}/api/v1/m0/auth/login`);
  await page.locator(`a[href*="login_hint=${hint}"]`).first().click();
  await page.waitForURL((u) => u.origin === WEB, { timeout: 60_000 });
}

/** Chemins des écrans principaux présents dans la navigation de la session. */
async function visibleScreens(page: Page): Promise<string[]> {
  await page.goto('/fr');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav).toBeVisible({ timeout: 60_000 });
  // La navigation est filtrée par les permissions de la session (chargée après `/me`).
  await page.waitForLoadState('networkidle');
  const hrefs = await nav
    .locator('a[href]')
    .evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
  const paths = new Set(hrefs.map((h) => h.replace(/^\/fr(?=\/|$)/, '') || '/'));
  return MAIN_SCREENS.filter((s) => paths.has(s.href)).map((s) => s.href);
}

function watch(page: Page, current: { screen: string }, problems: Problem[]): void {
  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith(API) || res.status() < 400) return;
    if (EXPECTED_4XX.some((r) => r.test(url))) return;
    const path = new URL(url).pathname;
    problems.push({
      screen: current.screen,
      kind: 'http',
      detail: `${res.request().method()} ${path} → ${res.status()}`,
    });
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Les 4xx/5xx sont déjà relevées par `response` (le navigateur les répète en console).
    if (/Failed to load resource/.test(text)) return;
    problems.push({ screen: current.screen, kind: 'console', detail: text.slice(0, 300) });
  });
  page.on('pageerror', (err) =>
    problems.push({ screen: current.screen, kind: 'pageerror', detail: err.message.slice(0, 300) }),
  );
}

for (const account of ACCOUNTS) {
  test(`${account.hint} : écrans principaux sans erreur (REQ-M0-013)`, async ({ page }) => {
    const problems: Problem[] = [];
    const current = { screen: 'connexion' };
    watch(page, current, problems);
    await login(page, account.hint);
    const screens = await visibleScreens(page);
    for (const e of account.expects) expect(screens, `${account.hint} voit ${e}`).toContain(e);

    for (const href of screens) {
      current.screen = href;
      const res = await page.goto(`/fr${href === '/' ? '' : href}`);
      if (!res || res.status() >= 400) {
        problems.push({ screen: href, kind: 'navigation', detail: `HTTP ${res?.status()}` });
        continue;
      }
      await expect(page.locator('main h1, h1').first()).toBeVisible({ timeout: 60_000 });
      await page.waitForLoadState('networkidle');
    }
    test.info().annotations.push({ type: 'écrans', description: screens.join(' ') });
    // Une ligne par écran vérifié et par problème (rapport du passage).
    process.stdout.write(`SMOKE ${account.hint} écrans ${screens.join(' ')}\n`);
    for (const p of problems) {
      process.stdout.write(`SMOKE ${account.hint} ${p.screen} ${p.kind} ${p.detail}\n`);
    }
    expect(problems, JSON.stringify(problems, null, 2)).toEqual([]);
  });
}
