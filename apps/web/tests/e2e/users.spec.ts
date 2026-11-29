import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-14 : écran E15 (utilisateurs et rôles) et rapport d'accès (REQ-M0-012).
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-012 liste des comptes, courriels masqués, rapport d’accès CSV', async ({ page }) => {
  await actAs(page.context(), 'admin');
  await page.goto('/fr/admin/users');
  await expect(page.getByRole('heading', { level: 1, name: fr.admin.users.title })).toBeVisible();
  const row = page.getByTestId('user-row').filter({ hasText: 'Camille Rédactrice (synthétique)' });
  await expect(row).toContainText('r•••@exemple.test');
  await expect(row).not.toContainText('redaction@exemple.test');
  await expect(row).toContainText(fr.roles.pv_specialist);
  const link = page.getByTestId('access-report-link');
  const response = await page.request.get((await link.getAttribute('href')) ?? '');
  expect(response.headers()['content-type']).toContain('text/csv');
  expect(await response.text()).toContain('Camille Rédactrice (synthétique)');
});

test('l’AQ télécharge le rapport mais ne voit pas la liste des comptes', async ({ page }) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/admin/users');
  await expect(page.getByTestId('access-report-link')).toBeVisible();
  await expect(page.getByText(fr.admin.users.noAccess)).toBeVisible();
  await expect(page.getByTestId('user-row')).toHaveCount(0);
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /admin/users (${locale})`, async ({ page }) => {
    await actAs(page.context(), 'admin');
    await page.goto(`/${locale}/admin/users`);
    await expect(page.getByRole('heading', { level: 1, name: m.admin.users.title })).toBeVisible();
    await expect(page.getByTestId('user-row').first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
