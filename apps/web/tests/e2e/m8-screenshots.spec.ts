import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { mockM8Api } from './helpers/m8-fixtures';

// Captures du jalon D8 (premier tableau de bord M8 sur données synthétiques) : écrans E1 à E5 en
// français, à la demande :
//   CAPTURE_SCREENSHOTS=1 pnpm --filter @biovigil/web test:e2e m8-screenshots
// API de M8 simulée par les réponses des services réels sur le jeu fixe `fixture-kpi@1`.
test.skip(!process.env.CAPTURE_SCREENSHOTS, 'CAPTURE_SCREENSHOTS=1 pour régénérer les captures');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

const m = messages.fr.m8;

async function capture(page: Page, name: string) {
  await page.screenshot({
    path: fileURLToPath(new URL(`../../../../docs/demos/D8/${name}.png`, import.meta.url)),
    fullPage: true,
  });
}

test('captures D8 des écrans de statistiques en français', async ({ page }) => {
  test.setTimeout(120_000);
  await mockM8Api(page, 'qa');

  await page.goto('/fr/stats/products');
  await expect(page.getByTestId('metric-KPI-M8-001')).toBeVisible();
  const card = page.getByTestId('metric-KPI-M8-006');
  await card.getByRole('button', { name: new RegExp(m.definition.button) }).click();
  await capture(page, 'e1-produits');

  await page.goto('/fr/stats/protocols');
  await expect(page.getByTestId('unavailable-e2c_studies')).toBeVisible();
  await capture(page, 'e2-protocoles');

  await page.goto('/fr/stats/compliance');
  await expect(page.getByTestId('metric-KPI-M8-050')).toBeVisible();
  await page
    .getByTestId('metric-KPI-M8-050')
    .getByText(m.chart.dataTable, { exact: true })
    .first()
    .click();
  await capture(page, 'e3-conformite');

  await page.goto('/fr/stats/snapshots');
  await page
    .getByRole('button', { name: /^BIO-STAT-/ })
    .first()
    .click();
  await expect(page.getByTestId('snapshot-detail')).toBeVisible();
  await capture(page, 'e4-instantanes');

  await page.goto('/fr/stats/definitions');
  await expect(page.getByTestId('definition-KPI-M8-001')).toBeVisible();
  await capture(page, 'e5-definitions');

  // Direction : petits nombres masqués, aucun passage au détail.
  await mockM8Api(page, 'executive');
  await page.goto('/fr/stats/products');
  await expect(page.getByTestId('metric-KPI-M8-002').getByText(/< 5/).first()).toBeVisible();
  await capture(page, 'e1-direction-petits-nombres');
});
