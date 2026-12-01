import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-50 : écrans E16 (paramètres et flags, maîtrise des changements à deux personnes) et E18
// (inventaire du système), sur l'API simulée.
const fr = messages.fr.core;
const en = messages.en.core;
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), text);

test('@REQ-M0-005 proposition par l’administration, approbation par l’AQ, valeur appliquée', async ({
  page,
}) => {
  const key = 'deadlines.default_reminders';
  await actAs(page.context(), 'admin');
  await page.goto('/fr/admin/config');
  await expect(page.getByRole('heading', { level: 1, name: fr.admin.config.title })).toBeVisible();
  // Flag de M0 à sa valeur prudente (courriel désactivé, QO-52).
  const flag = page.locator('[data-testid="flag-row"][data-key="notifications.email_enabled"]');
  await expect(flag).toContainText(fr.admin.config.off);

  await page.getByLabel(fr.admin.config.key).selectOption(key);
  await page.getByLabel(fr.admin.config.value).fill('["P-7D","P-2D","P0D"]');
  await page.getByLabel(fr.admin.config.reason, { exact: true }).fill('Rappel à J-7 (synthétique)');
  await page.getByRole('button', { name: fr.admin.config.submit }).click();
  await expect(page.getByText(fr.admin.config.proposed)).toBeVisible();
  const row = page.locator(`[data-testid="config-change-row"][data-key="${key}"]`).first();
  await expect(row).toContainText(fr.admin.config.statuses.proposed);
  // L'administration ne peut pas approuver (ni sa propre demande, ni sans permission).
  await expect(row.getByRole('button')).toHaveCount(0);

  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/admin/config');
  const pending = page.locator(`[data-testid="config-change-row"][data-key="${key}"]`).first();
  await page.getByLabel(fr.admin.config.decisionReason).fill('Revue AQ (synthétique)');
  await pending.getByRole('button', { name: fill(fr.admin.config.approveLabel, { key }) }).click();
  await expect(page.getByText(fill(fr.admin.config.approved, { key }))).toBeVisible();
  await expect(pending).toContainText(fr.admin.config.statuses.applied);

  await actAs(page.context(), 'admin');
  await page.goto('/fr/admin/config');
  await expect(page.locator(`[data-testid="setting-row"][data-key="${key}"]`)).toContainText(
    'P-7D',
  );
});

test('@REQ-M0-003 inventaire du système', async ({ page }) => {
  await actAs(page.context(), 'admin');
  await page.goto('/fr/admin/system');
  await expect(page.getByRole('heading', { level: 1, name: fr.admin.system.title })).toBeVisible();
  await expect(page.getByTestId('system-migrations')).toContainText('0001_core');
  const nav = page.getByRole('navigation', { name: fr.nav.label });
  await expect(nav.getByRole('link', { name: fr.nav.adminSystem })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  for (const [path, heading, user] of [
    ['/admin/config', m.admin.config.title, 'admin'],
    ['/admin/config', m.admin.config.title, 'reviewer'],
    ['/admin/system', m.admin.system.title, 'admin'],
  ] as const) {
    test(`axe-core : aucune violation WCAG 2.1 AA sur ${path} en tant que ${user} (${locale})`, async ({
      page,
    }) => {
      await actAs(page.context(), user);
      await page.goto(`/${locale}${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(
        page.getByRole('status').filter({ hasText: m.documents.common.loading }),
      ).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }
}
