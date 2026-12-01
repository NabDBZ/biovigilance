import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-34 : écran E10 (gabarits de M0, plans de signature).
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-033 catalogue des 10 gabarits et création d’un gabarit SOP en brouillon', async ({
  page,
}) => {
  await actAs(page.context(), 'approver');
  await page.goto('/fr/admin/templates');
  await expect(page.getByRole('heading', { level: 1, name: fr.templates.title })).toBeVisible();
  const rows = page.getByTestId('template-catalogue').locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText('TPL-CORE-SOP');
  // Rôle affiché en clair (« Assurance qualité »), plus le code « qa ».
  await expect(rows.first()).toContainText(`revu (${fr.roles.qa})`);
  await page.getByRole('button', { name: 'Créer le gabarit TPL-CORE-SOP' }).click();
  await expect(page.getByRole('status').filter({ hasText: /brouillon/ })).toBeVisible();
  await expect(page.getByTestId('templates')).toContainText('TPL-CORE-SOP');
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /admin/templates (${locale})`, async ({
    page,
  }) => {
    await actAs(page.context(), 'approver');
    await page.goto(`/${locale}/admin/templates`);
    await expect(page.getByRole('heading', { level: 1, name: m.templates.title })).toBeVisible();
    await expect(page.getByTestId('template-catalogue')).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
