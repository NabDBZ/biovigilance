import AxeBuilder from '@axe-core/playwright';
import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';

// Coquille web (lot M0-10) : navigation FR/EN et accessibilité WCAG 2.1 AA (01_architecture §7).
const fr = messages.fr;
const en = messages.en;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}) : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

test('« / » redirige vers /fr (français par défaut)', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page).toHaveTitle(fr.core.app.metaTitle);
});

test('accueil FR : en-tête, navigation et file « À faire aujourd’hui » vide', async ({ page }) => {
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1, name: fr.core.home.title })).toBeVisible();

  const nav = page.getByRole('navigation', { name: fr.core.nav.label });
  await expect(nav.getByRole('link', { name: fr.core.nav.home })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Entrées des modules M1 à M8 visibles pour l'utilisateur connecté (`GET /me` : pv_specialist).
  for (const ns of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'] as const) {
    await expect(nav.getByRole('link', { name: fr[ns].nav.main, exact: true })).toBeVisible();
  }
  // Filtrage par rôle : pv_specialist n'administre pas les utilisateurs.
  await expect(nav.getByRole('link', { name: fr.core.nav.adminUsers })).toHaveCount(0);

  const today = page.getByRole('region', { name: fr.core.widgets.today.title });
  await expect(today).toBeVisible();
  await expect(today.getByText(fr.core.widgets.today.empty)).toBeVisible();
});

test('le sélecteur de langue bascule en anglais puis revient en français', async ({ page }) => {
  await page.goto('/fr');
  const switcher = page.getByRole('navigation', { name: fr.core.localeSwitcher.label });
  await expect(switcher.getByRole('link', { name: fr.core.localeSwitcher.fr })).toHaveAttribute(
    'aria-current',
    'true',
  );

  await switcher.getByRole('link', { name: en.core.localeSwitcher.en }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: en.core.home.title })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: en.core.nav.label }).getByRole('link', {
      name: en.m1.nav.main,
    }),
  ).toBeVisible();
  await expect(page.getByText(en.core.widgets.today.empty)).toBeVisible();

  await page
    .getByRole('navigation', { name: en.core.localeSwitcher.label })
    .getByRole('link', { name: fr.core.localeSwitcher.fr })
    .click();
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
});

test('lien d’évitement et menu utilisateur au clavier', async ({ page }) => {
  await page.goto('/fr');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: fr.core.skipLink });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#contenu-principal$/);

  // Utilisateur connecté (`GET /me` de l'API simulée), pas un libellé de démonstration.
  const name = 'Camille Rédactrice (synthétique)';
  const button = page.getByRole('button', {
    name: fr.core.userMenu.button.replace('{name}', name),
  });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(fr.core.roles.pv_specialist)).toBeVisible();
  await expect(page.getByText('redaction@exemple.test')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('en-tête et navigation suivent l’utilisateur connecté (AQ)', async ({ page, context }) => {
  await context.addCookies([
    { name: 'bv_mock_user', value: 'reviewer', domain: '127.0.0.1', path: '/' },
  ]);
  await page.goto('/fr');
  const button = page.getByRole('button', {
    name: fr.core.userMenu.button.replace('{name}', 'Dominique Réviseure AQ (synthétique)'),
  });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByText(fr.core.roles.qa, { exact: true })).toBeVisible();
  const nav = page.getByRole('navigation', { name: fr.core.nav.label });
  // L'AQ approuve la configuration (core.settings.approve) mais n'administre pas les utilisateurs.
  await expect(nav.getByRole('link', { name: fr.core.nav.adminConfig })).toBeVisible();
  await expect(nav.getByRole('link', { name: fr.core.nav.adminUsers })).toHaveCount(0);
});

for (const locale of ['fr', 'en'] as const) {
  test(`axe-core : aucune violation WCAG 2.1 AA sur la coquille (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}`);
    await expectNoAxeViolations(page);
  });

  test(`axe-core : aucune violation avec le menu utilisateur ouvert (${locale})`, async ({
    page,
  }) => {
    await page.goto(`/${locale}`);
    const name = 'Camille Rédactrice (synthétique)';
    await page
      .getByRole('button', { name: messages[locale].core.userMenu.button.replace('{name}', name) })
      .click();
    await expectNoAxeViolations(page);
  });
}

test('axe-core : aucune violation en affichage étroit (mobile)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fr');
  await expectNoAxeViolations(page);
});

test('navigation mobile : tiroir ouvert au clavier, fermé par Échap, sans violation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fr');
  const toggle = page.getByRole('button', { name: fr.core.shell.menuOpen });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const nav = page.getByRole('navigation', { name: fr.core.nav.label });
  await expect(nav.getByRole('link', { name: fr.core.nav.home })).toBeVisible();
  await expect(page.getByRole('button', { name: fr.core.shell.menuClose })).toBeFocused();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(nav).toBeHidden();
});

test('barre latérale repliable : libellés conservés pour les lecteurs d’écran', async ({
  page,
}) => {
  await page.goto('/fr');
  await page.getByRole('button', { name: fr.core.shell.collapse }).click();
  const nav = page.getByRole('navigation', { name: fr.core.nav.label });
  await expect(nav.getByRole('link', { name: fr.core.nav.home })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.getByRole('button', { name: fr.core.shell.expand }).click();
  await expect(page.getByRole('button', { name: fr.core.shell.collapse })).toBeVisible();
});
