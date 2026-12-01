import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lots M0-36 à M0-39 : écran E11 (import antérieur, revue, procès-verbal de transfert).
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-039 @REQ-M0-050 lot : dépôt, revue (confirmer, exclure), clôture et procès-verbal', async ({
  page,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/imports');
  await page.getByLabel(fr.imports.source).fill('Lecteur réseau synthétique');
  await page.getByTestId('create-batch').click();
  await page.getByTestId('import-batches').getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: /BIO-IMP-2026-/ })).toBeVisible();
  await page.getByTestId('import-upload').setInputFiles([
    { name: 'rapport.txt', mimeType: 'text/plain', buffer: Buffer.from('Rapport synthétique') },
    {
      name: 'notes-patient.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Notes synthétiques'),
    },
  ]);
  const items = page.getByTestId('import-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(1)).toContainText(fr.imports.pii);
  await items.nth(0).getByRole('button', { name: fr.imports.confirm, exact: true }).click();
  await items.nth(0).getByLabel(fr.imports.form.classification).fill('CORE-POL');
  await items.nth(0).getByRole('button', { name: fr.imports.confirmSubmit, exact: true }).click();
  await expect(items.nth(0)).toHaveAttribute('data-status', 'confirmed');
  await items.nth(1).getByLabel(fr.imports.excludeReason).fill('Hors périmètre');
  await items.nth(1).getByRole('button', { name: fr.imports.exclude }).click();
  await expect(items.nth(1)).toHaveAttribute('data-status', 'excluded');
  await page.getByTestId('close-batch').click();
  await expect(page.getByRole('link', { name: fr.imports.transferRecord })).toBeVisible();
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /imports (${locale})`, async ({ page }) => {
    await actAs(page.context(), 'reviewer');
    await page.goto(`/${locale}/imports`);
    await expect(page.getByRole('heading', { level: 1, name: m.imports.title })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
