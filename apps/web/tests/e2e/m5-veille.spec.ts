import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import { PRODUCT } from './helpers/m5-fixtures';
import { DEAL, mockM5VeilleApi } from './helpers/m5-veille-fixtures';

// Lots M5-35 à M5-38 et écran E2 : concédants (E5, E6), veille (E7, E8), veille réglementaire
// (E9, E13), recherches, sources, référentiel, import (E10 à E12, E15), fiche produit (E2).
// API de M5 interceptée avec des réponses synthétiques validées par les contrats ; axe-core sans
// violation en FR et en EN.
for (const [locale, m] of [
  ['fr', messages.fr.m5],
  ['en', messages.en.m5],
] as const) {
  test.describe(`M5 veille et concédants (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`E5 et E6 : pipeline, contacts masqués, financiers masqués, avancement (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM5VeilleApi(page);
      await page.goto(`/${locale}/licensors`);
      await expect(page.getByRole('heading', { level: 1, name: m.licensors.title })).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 2, name: `${m.dealStages.contacted} (1)` }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: 'SYNTH Pharma Inc.' }).click();
      await expect(page).toHaveURL(new RegExp(`/licensors/${DEAL}`));
      await expect(
        page.getByTestId('contacts').getByRole('cell', { name: m.common2.masked }),
      ).toBeVisible();
      await expect(page.getByTestId('financials')).toContainText(m.licensors.financialsHidden);
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.licensors.advance }).click();
      await expect(page.getByRole('status').filter({ hasText: m.common2.saved })).toBeVisible();
      expect(calls.deals).toEqual([{ stage: 'nda_signed' }]);
    });

    test(`E7 et E8 : veille par molécule, triage de bout en bout (${locale})`, async ({ page }) => {
      const calls = await mockM5VeilleApi(page);
      await page.goto(`/${locale}/watch`);
      await expect(page.getByTestId('watchlist').getByText('Synthétamine')).toBeVisible();
      await expect(page.getByTestId('products').getByText('SYNTH-GEN')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/watch/alerts`);
      const row = page.getByTestId('alerts');
      await expect(row.getByText(m.severities.high)).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel(m.alerts.createTask).check();
      await page.getByRole('button', { name: m.alerts.triage }).click();
      await expect(page.getByRole('status').filter({ hasText: m.alerts.done })).toBeVisible();
      await expect(row.getByText(m.alertStatuses.actionable)).toBeVisible();
      expect(calls.triage).toEqual([{ decision: 'actionable', createTask: true }]);
    });

    test(`E9 et E13 : présélection d’un changement, question marquée envoyée (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM5VeilleApi(page);
      await page.goto(`/${locale}/regulatory`);
      await expect(page.getByTestId('regulatory').getByText(m.impacts.high)).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.regulatory.screen }).click();
      await expect(page.getByRole('status').filter({ hasText: m.regulatory.done })).toBeVisible();
      expect(calls.regActions).toEqual(['screen']);
      await page.goto(`/${locale}/regulatory/questions`);
      await expect(page.getByTestId('questions').getByText('M5-Q-SYNTH-1')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: `${m.questions.markSent} M5-Q-SYNTH-1` }).click();
      await expect(page.getByRole('status').filter({ hasText: m.questions.done })).toBeVisible();
      expect(calls.questions).toEqual([{ status: 'sent' }]);
    });

    test(`E10 à E12 et E15 : recherche manuelle, téléversement de bout en bout, référentiel, import (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM5VeilleApi(page);
      await page.goto(`/${locale}/searches`);
      await expect(page.getByTestId('searches').getByText('SYNTHETAMINE 30 mg')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel(m.searches.queryText, { exact: true }).fill('Recherche SYNTH');
      await page.getByLabel(m.searches.resultSummary, { exact: true }).fill('Aucun résultat SYNTH');
      await page.getByRole('button', { name: m.searches.create }).click();
      await expect(page.getByRole('status').filter({ hasText: m.searches.created })).toBeVisible();
      expect(calls.searches).toHaveLength(1);

      await page.goto(`/${locale}/sources`);
      await expect(page.getByTestId('sources').getByText('S09')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel(m.sources.file).setInputFiles({
        name: 'SCRSAMDonneesOuvertes.json',
        mimeType: 'application/json',
        buffer: Buffer.from('[]'),
      });
      await page.getByRole('button', { name: m.sources.upload }).click();
      await expect(page.getByRole('status').filter({ hasText: m.sources.uploaded })).toBeVisible();
      expect(calls.files).toBe(1);
      expect(calls.uploads).toEqual([
        expect.objectContaining({ fileId: expect.stringMatching(/^019acb00/) }),
      ]);

      await page.goto(`/${locale}/reference`);
      await expect(page.getByText('HC_FEE_ADMIN_SUB')).toBeVisible();
      await expectNoAxeViolations(page);

      await page.goto(`/${locale}/import`);
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.import.run }).click();
      await expect(page.getByTestId('report').getByText('file_missing')).toBeVisible();
      expect(calls.imports).toEqual([expect.objectContaining({ dryRun: true })]);
    });

    test(`E2 fiche produit (${locale})`, async ({ page }) => {
      await mockM5VeilleApi(page);
      await page.goto(`/${locale}/registration/products/${PRODUCT}`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'SYNTH Méthylphénidate ER' }),
      ).toBeVisible();
      await expect(page.getByTestId('presentations').getByText(m.product.dinPending)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}
