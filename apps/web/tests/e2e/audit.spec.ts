import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lot M0-22 : écran E14 (piste d'audit) et espace inspecteur en lecture seule.
const fr = messages.fr.core;
const en = messages.en.core;
const INSPECTOR_ID = '0190a000-0000-7000-8000-00000000d106';

test('@REQ-M0-020 @REQ-M0-024 piste d’audit : recherche, chaîne vérifiée, échantillon de revue', async ({
  page,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/audit');
  await expect(page.getByRole('heading', { level: 1, name: fr.audit.title })).toBeVisible();
  await expect(page.getByTestId('audit-timeline').first()).toBeVisible();
  await page.getByTestId('verify-chain').click();
  await expect(page.getByTestId('chain-result')).toContainText(/intègre/);
  const review = page.getByRole('region', { name: fr.audit.review.title });
  await review.getByLabel(fr.audit.filters.from).fill('2020-01-01');
  await review.getByLabel(fr.audit.filters.to).fill('2030-12-31');
  await page.getByTestId('review-sample').click();
  await expect(page.getByTestId('review-result')).toContainText(/graine/);
});

test('@REQ-M0-023 @REQ-M0-047 session d’inspection : l’inspecteur exporte, l’export est remis', async ({
  page,
  browser,
}) => {
  await actAs(page.context(), 'reviewer');
  await page.goto('/fr/inspection');
  await page.getByLabel(fr.inspection.form.authority).fill('Santé Canada (synthétique)');
  await page.getByLabel(fr.inspection.form.inspectors).fill(INSPECTOR_ID);
  const now = new Date();
  const local = (d: Date) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel(fr.inspection.form.from).fill(local(new Date(now.getTime() - 3_600_000)));
  await page
    .getByLabel(fr.inspection.form.to)
    .fill(local(new Date(now.getTime() + 9 * 86_400_000)));
  await page.getByTestId('open-session').click();
  await expect(page.getByText(fr.inspection.opened)).toBeVisible();

  const ctx = await browser.newContext();
  await actAs(ctx, 'inspector');
  const p2 = await ctx.newPage();
  await p2.goto('/fr/inspection');
  await p2.getByTestId('inspection-sessions').getByRole('link').first().click();
  await expect(p2.getByText(fr.inspection.readOnly)).toBeVisible();
  await p2.getByTestId('session-export-csv').click();
  await expect(p2.getByTestId('items-provided')).toContainText(/Export de la piste d’audit/);
  // Lecture seule : ni clôture, ni gestion des sessions.
  await expect(p2.getByRole('button', { name: fr.inspection.close })).toHaveCount(0);
  await ctx.close();
});

for (const locale of ['fr', 'en'] as const) {
  const m = locale === 'fr' ? fr : en;
  test(`axe-core : aucune violation WCAG 2.1 AA sur /audit et /inspection (${locale})`, async ({
    page,
  }) => {
    await actAs(page.context(), 'reviewer');
    await page.goto(`/${locale}/audit`);
    await expect(page.getByRole('heading', { level: 1, name: m.audit.title })).toBeVisible();
    await expect(page.getByTestId('audit-timeline').first()).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto(`/${locale}/inspection`);
    await expect(page.getByRole('heading', { level: 1, name: m.inspection.title })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
