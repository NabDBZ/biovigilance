import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-43 : écran E13 (référentiels) — listes, fiches, modification motivée, historique.
const fr = messages.fr.core;
const en = messages.en.core;

test('@REQ-M0-019 @REQ-M0-021 modification d’un produit avec motif, historique avant/après', async ({
  page,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/referentials/product');
  await expect(page.getByRole('heading', { level: 1, name: fr.referentials.title })).toBeVisible();
  await page.getByRole('link', { name: 'SYNTHÉTAMINE (synthétique)' }).click();
  await expect(page.getByTestId('referential-title')).toHaveText('SYNTHÉTAMINE (synthétique)');
  const form = page.getByRole('region', { name: fr.referentials.editTitle });
  await form.getByLabel(new RegExp(`^${fr.referentials.fields.storageCondition}`)).fill('15-25 °C');
  // Sans motif : refus (REASON_REQUIRED).
  await page.getByTestId('referential-save').click();
  await expect(page.locator('[data-error-code="REASON_REQUIRED"]')).toBeVisible();
  await page.getByTestId('referential-reason').fill('Correction selon la monographie');
  await page.getByTestId('referential-save').click();
  await expect(page.getByText(fr.referentials.updated)).toBeVisible();
  await expect(page.locator('[data-field="storageCondition"]')).toHaveText('15-25 °C');
  const timeline = page.getByTestId('audit-timeline');
  await expect(timeline).toContainText('Correction selon la monographie');
  await expect(timeline).toContainText('15-25 °C');
});

test('personnes : noms masqués par défaut ; lecture seule sans droit d’écriture', async ({
  page,
}) => {
  await actAs(page.context(), 'author');
  await page.goto('/fr/referentials/person');
  const rows = page.getByTestId('referential-row');
  await expect(rows.first()).toContainText('•••');
  await rows.first().getByRole('link').click();
  await expect(page.getByTestId('referential-title')).toContainText('•••');
  await page.getByRole('button', { name: fr.referentials.pii.show }).click();
  await expect(page.getByTestId('referential-title')).not.toContainText('•••');
  await expect(page.getByTestId('referential-save')).toHaveCount(0);
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /referentials (${locale})`, async ({
    page,
  }) => {
    await actAs(page.context(), 'reviewer');
    await page.goto(`/${locale}/referentials/substance`);
    await expect(page.getByRole('heading', { level: 1, name: m.referentials.title })).toBeVisible();
    await expect(page.getByTestId('referential-row').first()).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByTestId('referential-row').first().getByRole('link').click();
    await expect(page.getByTestId('referential-title')).toBeVisible();
    await expect(page.getByRole('heading', { name: m.referentials.history })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
