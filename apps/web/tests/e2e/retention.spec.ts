import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-29 : écran E17 (conservation, gels juridiques, demandes de destruction).
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-048 règles exportables, gel juridique, demande de destruction', async ({ page }) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/admin/retention');
  await expect(page.getByRole('heading', { level: 1, name: fr.retention.title })).toBeVisible();
  await expect(page.getByTestId('retention-classes')).toContainText('PV_RECORDS_25Y');
  await expect(page.getByTestId('retention-csv')).toHaveAttribute('href', /format=csv/);
  const docs = page.getByTestId('eligible-documents');
  await docs.getByRole('checkbox').first().check();
  await page.getByLabel(fr.retention.reason).fill('Litige synthétique');
  await page.getByTestId('place-hold').click();
  await expect(page.getByText(fr.retention.holdPlaced)).toBeVisible();
  await expect(page.getByTestId('legal-holds')).toContainText('Litige synthétique');
  await docs.getByRole('checkbox').first().check();
  await page.getByLabel(fr.retention.reason).fill('Fin de conservation (synthétique)');
  await page.getByTestId('request-disposal').click();
  await expect(page.getByTestId('disposals')).toContainText(/BIO-DSP-2026-\d{6}/);
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /admin/retention (${locale})`, async ({
    page,
  }) => {
    await actAs(page.context(), 'reviewer');
    await page.goto(`/${locale}/admin/retention`);
    await expect(page.getByRole('heading', { level: 1, name: m.retention.title })).toBeVisible();
    await expect(page.getByTestId('retention-classes')).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
