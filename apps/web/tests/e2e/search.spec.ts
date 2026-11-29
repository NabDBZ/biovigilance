import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-41 : écran E12 (recherche), barre globale ⌘K, recherches sauvegardées (REQ-M0-043).
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-043 recherche FR/EN avec extraits surlignés, sans résultat inaccessible', async ({
  page,
}) => {
  await actAs(page.context(), 'author');
  await page.goto('/fr/search?q=methylphenidate&dins=99000001');
  await expect(page.getByRole('heading', { level: 1, name: fr.search.title })).toBeVisible();
  const hits = page.getByTestId('search-hit');
  await expect(hits).toHaveCount(2);
  await expect(hits.first().locator('mark').first()).toBeVisible();
  await expect(page.getByTestId('search-results')).not.toContainText('Rappel synthétique');
  // Facette de type : seulement la politique.
  await page.getByRole('checkbox', { name: /Politique/ }).click();
  await expect(page).toHaveURL(/types=policy/);
  await expect(hits).toHaveCount(1);
});

test('barre globale : Ctrl+K place le focus, la validation ouvre la recherche', async ({
  page,
}) => {
  await actAs(page.context(), 'author');
  await page.goto('/fr');
  await page.keyboard.press('Control+k');
  const box = page.getByTestId('global-search');
  await expect(box).toBeFocused();
  await box.fill('pharmacovigilance');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/fr\/search\?q=pharmacovigilance/);
  await expect(page.getByTestId('search-hit').first()).toBeVisible();
});

test('recherche sauvegardée partagée, visible d’un collègue', async ({ page, browser }) => {
  await actAs(page.context(), 'author');
  await page.goto('/fr/search?q=signaux');
  await page.getByLabel(fr.search.saved.name).fill('Signaux méthylphénidate');
  await page.getByLabel(fr.search.saved.shared).check();
  await page.getByTestId('save-search').click();
  await expect(page.getByTestId('saved-searches')).toContainText('Signaux méthylphénidate');
  const other = await browser.newContext();
  await actAs(other, 'reviewer');
  const p2 = await other.newPage();
  await p2.goto('/fr/search');
  await expect(p2.getByTestId('saved-searches')).toContainText('Signaux méthylphénidate');
  await p2.getByRole('link', { name: 'Signaux méthylphénidate' }).click();
  await expect(p2.getByTestId('search-hit').first()).toBeVisible();
  await other.close();
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /search (${locale})`, async ({ page }) => {
    await actAs(page.context(), 'author');
    await page.goto(`/${locale}/search?q=pharmacovigilance`);
    await expect(page.getByRole('heading', { level: 1, name: m.search.title })).toBeVisible();
    await expect(page.getByTestId('search-hit').first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
